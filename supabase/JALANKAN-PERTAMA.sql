-- ATELIER DUA KENARI · jalankan di SQL Editor project Supabase "dua-kenari". Aman diulang.
-- File ini DIBUAT OTOMATIS oleh supabase/gabung.py dari SQL tiap produk. Jangan diedit langsung.

do $$ begin
  if to_regclass('public.pos_notas') is not null or to_regnamespace('kenari') is not null then
    raise exception 'Ini project bersama Usaha Koi & Kenari: jalankan supabase/JALANKAN-DI-USAHA.sql, bukan JALANKAN-PERTAMA.sql';
  end if;
end $$;

-- ===================== Hak akses API untuk pemilik yang login (baris tetap dijaga RLS; produk boleh mencabut sesudahnya)
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ===================== Undangan Digital: events, guests, rsvps, wishes (produk/undangan-digital/supabase/schema.sql)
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
create or replace function public.jadwal_untuk(c jsonb, p_grp text)
returns jsonb language sql immutable set search_path = public as $$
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
revoke all on function public.jadwal_untuk(jsonb, text) from public, anon, authenticated;

-- ---------- Link pribadi diteruskan ke HP lain: Pantau atau Kunci (25 Des 2026) ----------
-- Tanpa baris di undangan_atur = acara lama, tidak ada yang berubah. Pantau: siapa pun yang memegang link bisa membuka, jumlah HP dihitung.
-- Kunci: isi undangan hanya dikirim ke HP yang terdaftar; HP di atas batas minta izin ke pengantin. Diatur lewat catin.sql.
create table if not exists public.undangan_atur (
  event_id uuid primary key references public.events(id) on delete cascade,
  mode text not null default 'pantau' check (mode in ('pantau', 'kunci'))
);
create table if not exists public.tamu_atur (
  guest_id uuid primary key references public.guests(id) on delete cascade,
  batas_hp smallint not null default 2 check (batas_hp between 1 and 10),
  link_baru boolean not null default false,          -- link diganti dan yang baru belum dikirim
  diingatkan timestamptz
);
create table if not exists public.tamu_hp (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.guests(id) on delete cascade,
  hp_hash text not null,                              -- sha256 kunci acak di HP tamu; kunci aslinya tidak disimpan
  status text not null check (status in ('masuk', 'menunggu', 'ditolak', 'dikeluarkan')),
  siapa varchar(60),
  pertama timestamptz not null default now(),
  unique (guest_id, hp_hash)
);
alter table public.undangan_atur enable row level security;
alter table public.tamu_atur enable row level security;
alter table public.tamu_hp enable row level security;
revoke all on public.undangan_atur, public.tamu_atur, public.tamu_hp from anon, authenticated;

create or replace function public.undangan__kunci(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from undangan_atur where event_id = p_event and mode = 'kunci');
$$;
revoke all on function public.undangan__kunci(uuid) from public, anon, authenticated;

-- Kode bersama yang berlaku (tanpa spasi/tanda, huruf besar); null bila bukan kode buatan dasbor (minimal 10, ada huruf dan angka).
create or replace function public.pintu_kode(p text)
returns text language sql immutable set search_path = public as $$
  select case when length(k) >= 10 and k ~ '[0-9]' and k ~ '[A-Z]' then k end
  from (select regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g') as k) x;
$$;

-- Tamu (undangan): sampul saja kalau terkunci; isi lengkap tanpa config.pintu kalau kode tamu cocok atau pintu mati.
create or replace function public.get_event(p_slug text, p_code text default null)
returns jsonb language sql stable security definer set search_path = public as $$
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
        'pintu_bersama', public.pintu_kode(e.config->'pintu'->>'kode') is not null,
        'pintu_wa', nullif(regexp_replace(coalesce(e.config->'pintu'->>'wa', ''), '[^0-9]', '', 'g'), '')))
    else public.jadwal_untuk(e.config - 'pintu', g.grp) || jsonb_build_object(
           'style', e.style,
           'guest_name', g.name, 'guest_group', g.grp, 'guest_max', coalesce(g.max_pax, 10))
  end) #- '{guestbook,kunci_suara}' #- '{guestbook,link_suara}'
  from events e left join guests g on g.event_id = e.id and g.code = lower(p_code)
  cross join lateral (select public.undangan__kunci(e.id) as kunci) k where e.slug = p_slug and e.status = 'live';
$$;

-- Tamu menekan "Buka undangan". p_hp = kunci acak yang disimpan HP itu. Jawaban: masuk | penuh | menunggu | ditolak | salah.
-- Di mode Kunci, isi lengkap hanya ikut bersama status "masuk".
create or replace function public.undangan_buka(p_slug text, p_code text, p_hp text, p_siapa text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
  return jsonb_build_object('status', 'masuk', 'isi', (public.jadwal_untuk(e.config - 'pintu', g.grp) || jsonb_build_object(
    'style', e.style, 'guest_name', g.name, 'guest_group', g.grp, 'guest_max', coalesce(g.max_pax, 10))) #- '{guestbook,kunci_suara}' #- '{guestbook,link_suara}');
end $$;

-- RSVP, ucapan, dan konfirmasi hadiah dari undangan mode Kunci lewat sini, supaya HP-nya ikut diperiksa (pemicu hp_jaga).
create or replace function public.tamu_kirim(p_slug text, p_code text, p_hp text, p_apa text, p_isi jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform set_config('kenari.hp', encode(sha256(convert_to(coalesce(p_hp, ''), 'UTF8')), 'hex'), true);
  if p_apa = 'rsvp' then
    perform public.submit_rsvp_v2(p_slug, p_code, p_isi->>'name', p_isi->>'attend', least(99, (substring(p_isi->>'count' from '^\d{1,4}'))::int), coalesce(p_isi->'answers', '{}'::jsonb));
  elsif p_apa = 'ucapan' then
    perform public.submit_wish(p_slug, p_code, p_isi->>'name', p_isi->>'text', coalesce(p_isi->>'anon', '') = 'true', p_isi->>'trap');
  elsif p_apa = 'hadiah' then
    perform public.submit_gift(p_slug, p_code, p_isi->>'name', p_isi->>'via', p_isi->>'note', p_isi->>'trap');
  else raise exception 'Isian tidak dikenali' using errcode = '22023';
  end if;
end $$;

-- Ucapan di mode Kunci hanya untuk HP yang terdaftar (nama tamu dan hadir/tidak ikut terbaca di sana). Menimpa get_wishes dari schema.sql.
create or replace function public.get_wishes(p_slug text, p_code text default null)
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
    and (not public.undangan__kunci(e.id) or exists (select 1 from guests g join tamu_hp h on h.guest_id = g.id
      where g.event_id = e.id and g.code = lower(p_code) and h.status = 'masuk' and h.hp_hash = current_setting('kenari.hp', true)))
  order by w.created_at desc limit 200;
$$;
create or replace function public.tamu_ucapan(p_slug text, p_code text, p_hp text)
returns table("id" uuid, "name" text, "text" text, "at" timestamptz, "attend" text, "reply" text, "reply_at" timestamptz, "likes" int)
language plpgsql volatile security definer set search_path = public as $$
begin
  perform set_config('kenari.hp', encode(sha256(convert_to(coalesce(p_hp, ''), 'UTF8')), 'hex'), true);
  return query select * from public.get_wishes(p_slug, p_code);
end $$;
revoke all on function public.tamu_ucapan(text,text,text) from public, anon, authenticated;
grant execute on function public.tamu_ucapan(text,text,text) to anon, authenticated;

create or replace function public.hp_jaga()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.undangan__kunci(new.event_id) and not coalesce(public.is_pemilik(), false) and not exists (
    select 1 from tamu_hp where guest_id = new.guest_id and status = 'masuk' and hp_hash = current_setting('kenari.hp', true)) then
    raise exception 'HP ini belum diizinkan membuka undangan. Buka lagi link kalian.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.hp_jaga(), public.undangan_buka(text,text,text,text), public.tamu_kirim(text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.undangan_buka(text,text,text,text), public.tamu_kirim(text,text,text,text,jsonb) to anon, authenticated;
drop trigger if exists hp_jaga on public.rsvps;
create trigger hp_jaga before insert or update on public.rsvps for each row execute function public.hp_jaga();
drop trigger if exists hp_jaga on public.wishes;
create trigger hp_jaga before insert on public.wishes for each row execute function public.hp_jaga();
drop trigger if exists hp_jaga on public.gift_confirms;
create trigger hp_jaga before insert on public.gift_confirms for each row execute function public.hp_jaga();

-- Percobaan kode bersama yang salah (untuk batas tebakan) dan permintaan izin dari tamu.
create table if not exists public.pintu_coba (
  event_id uuid not null references public.events(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists pintu_coba_event on public.pintu_coba(event_id, created_at desc);
alter table public.pintu_coba enable row level security;
revoke all on public.pintu_coba from anon, authenticated;

create table if not exists public.pintu_minta (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name varchar(60) not null,
  phone varchar(15) not null check (phone ~ '^[0-9]{8,15}$'),
  note varchar(160),
  status text not null default 'baru' check (status in ('baru', 'disetujui', 'ditolak')),
  guest_id uuid references public.guests(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists pintu_minta_event on public.pintu_minta(event_id, created_at desc);
alter table public.pintu_minta enable row level security;
drop policy if exists owner_pintu_minta on public.pintu_minta;
create policy owner_pintu_minta on public.pintu_minta for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
revoke all on public.pintu_minta from anon;

-- Nomor HP Indonesia ke bentuk 62…; null kalau tidak masuk akal.
create or replace function public.pintu_hp(p text)
returns text language sql immutable set search_path = public as $$
  select case when d ~ '^0[0-9]{7,13}$' then '62' || substr(d, 2) when d ~ '^[0-9]{8,15}$' then d end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x;
$$;

-- Kode bersama + nama -> kode tamu pribadi (tamu yang sama dengan nama yang sama mendapat kode yang sama); kode salah -> null.
-- KEAMANAN: maks. 20 tebakan salah per acara per 10 menit, maks. 60 tamu baru lewat kode bersama per jam.
create or replace function public.pintu_masuk(p_slug text, p_kode text, p_nama text)
returns text language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_cfg jsonb; v_nama text := btrim(coalesce(p_nama, '')); v_code text;
begin
  select id, config into v_event, v_cfg from events where slug = p_slug and status = 'live';
  if v_event is null then raise exception 'Undangan tidak ditemukan'; end if;
  if coalesce(v_cfg->'pintu'->>'aktif', 'false') <> 'true' or public.pintu_kode(v_cfg->'pintu'->>'kode') is null then raise exception 'Undangan ini tidak memakai kode bersama'; end if;
  -- KEAMANAN: the right code is checked first, so a flood of wrong guesses cannot lock invited guests out;
  -- only wrong guesses count toward the cap (100 per 10 minutes per event).
  if public.pintu_kode(p_kode) is distinct from public.pintu_kode(v_cfg->'pintu'->>'kode') then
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
create or replace function public.pintu_minta_izin(p_slug text, p_nama text, p_hp text, p_pesan text, p_trap text default '')
returns void language plpgsql security definer set search_path = public as $$
declare v_event uuid; v_nama text := btrim(coalesce(p_nama, '')); v_hp text := public.pintu_hp(p_hp);
begin
  if coalesce(p_trap, '') <> '' then return; end if;
  select id into v_event from events where slug = p_slug and status = 'live' and (coalesce(config->'pintu'->>'aktif', 'false') = 'true' or public.undangan__kunci(id));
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
create or replace function public.pintu_setujui(p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare r record; v_code text;
begin
  select m.*, e.owner into r from pintu_minta m join events e on e.id = m.event_id where m.id = p_id;
  if r.id is null or r.owner is null or r.owner is distinct from public.uid_masuk() then raise exception 'Permintaan tidak ditemukan atau bukan acara Anda'; end if;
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

create or replace function public.pintu_tolak(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update pintu_minta m set status = 'ditolak' from events e where e.id = m.event_id and m.id = p_id and e.owner = public.uid_masuk();
  if not found then raise exception 'Permintaan tidak ditemukan atau bukan acara Anda'; end if;
end $$;

-- Selama pintu aktif: RSVP, ucapan, dan konfirmasi hadiah hanya dari tamu yang punya kode (guest_id terisi).
create or replace function public.pintu_jaga()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.guest_id is null and exists (select 1 from events e where e.id = new.event_id and coalesce(e.config->'pintu'->>'aktif', 'false') = 'true') then
    raise exception 'Undangan ini hanya untuk tamu yang diundang';
  end if;
  return new;
end $$;
drop trigger if exists pintu_jaga on public.rsvps;
create trigger pintu_jaga before insert or update on public.rsvps for each row execute function public.pintu_jaga();
-- KEAMANAN: fungsi pemicu tidak perlu bisa dipanggil lewat API (pemicu tetap jalan).
revoke all on function public.pintu_jaga() from public, anon, authenticated;
drop trigger if exists pintu_jaga on public.wishes;
create trigger pintu_jaga before insert on public.wishes for each row execute function public.pintu_jaga();
drop trigger if exists pintu_jaga on public.gift_confirms;
create trigger pintu_jaga before insert on public.gift_confirms for each row execute function public.pintu_jaga();

revoke all on function public.pintu_kode(text), public.pintu_masuk(text,text,text), public.pintu_minta_izin(text,text,text,text,text),
  public.pintu_setujui(uuid), public.pintu_tolak(uuid), public.pintu_hp(text), public.pintu_jaga() from public, anon;
grant execute on function public.get_event(text,text), public.pintu_masuk(text,text,text), public.pintu_minta_izin(text,text,text,text,text) to anon, authenticated;
grant execute on function public.pintu_setujui(uuid), public.pintu_tolak(uuid) to authenticated;


-- ===================== Perangkat acara bersama (event_devices) (produk/bersama/supabase/perangkat.sql)
-- Kode perangkat acara (BERSAMA untuk semua produk Dua Kenari: buku tamu, booth, telepon, digicam).
-- KONVENSI: tablet/telepon acara masuk dengan kode perangkat per acara, bukan akun pemilik.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql, SEBELUM file SQL produk yang memakainya.

create extension if not exists pgcrypto;

create table if not exists public.event_devices (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  label text not null default 'Perangkat acara' check (char_length(label) between 1 and 80),
  code_hash text not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.event_devices enable row level security;
revoke all on public.event_devices from anon;
drop policy if exists owner_event_devices on public.event_devices;
-- Pemilik boleh melihat & mencabut perangkat acaranya (kolom code_hash tidak berguna tanpa kode aslinya).
create policy owner_event_devices on public.event_devices for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- KEAMANAN: kode boleh dibatasi ke satu produk (kolom produk). Kode QR meja digicam dibagikan ke tamu, jadi kode itu
-- tidak boleh membuka buku tamu, telepon, booth, atau pemutar lagu. produk kosong = kode tablet/perangkat umum (seperti dulu).
alter table public.event_devices add column if not exists produk text
  check (produk is null or produk in ('buku-tamu-digital', 'ipadbooth-acara', 'qr-digicam', 'telepon-pesan-suara', 'vinyl-player'));
-- 'buku-tamu-pos' = QR pos penerima tamu: hanya untuk mendaftarkan HP kru, yang baru bekerja setelah disetujui pemilik (guestbook.sql).
alter table public.event_devices drop constraint if exists event_devices_produk_check;
alter table public.event_devices add constraint event_devices_produk_check
  check (produk is null or produk in ('buku-tamu-digital', 'ipadbooth-acara', 'qr-digicam', 'telepon-pesan-suara', 'vinyl-player', 'buku-tamu-pos'));

-- Pemilik: buat kode perangkat baru untuk satu acara. Kode hanya tampil sekali (yang disimpan hanya hash).
drop function if exists public.device_new(text, text);
create or replace function public.device_new(p_slug text, p_label text default 'Perangkat acara', p_produk text default null)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; v_code text;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_code := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 8));
  insert into event_devices(event_id, label, code_hash, produk) values (v_event, coalesce(nullif(btrim(p_label), ''), 'Perangkat acara'), crypt(v_code, gen_salt('bf')), p_produk);
  return v_code;
end $$;

-- Dipakai fungsi produk lain dan Edge Function r2-sign: id acara bila kode perangkat cocok & acara live.
-- p_produk = produk yang bertanya; kode yang dibatasi ke produk lain ditolak. Tanpa p_produk (r2-sign versi lama) semua kode diterima.
drop function if exists public.device_event(text, text);
create or replace function public.device_event(p_slug text, p_code text, p_produk text default null)
returns uuid language sql stable security definer set search_path = public, extensions as $$
  select e.id from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked
    and (p_produk is null or d.produk is null or d.produk = p_produk)
    and char_length(coalesce(p_code, '')) between 6 and 40 and d.code_hash = crypt(lower(p_code), d.code_hash)
  limit 1;
$$;

revoke all on function public.device_new(text,text,text), public.device_event(text,text,text) from public, anon, authenticated;
grant execute on function public.device_new(text,text,text) to authenticated;
grant execute on function public.device_event(text,text,text) to service_role;   -- untuk Edge Function r2-sign


-- ===================== Foto & musik undangan (Supabase Storage) (supabase/penyimpanan.sql)
-- Foto & musik undangan disimpan di Supabase Storage (bucket "undangan"), PUBLIK karena tamu harus bisa melihatnya.
-- Hanya pemilik acara yang bisa mengunggah, mengganti, atau menghapus file di folder <slug>/ miliknya. Aman diulang.
-- Foto tamu (booth, digicam, buku tamu) dan suara TETAP di Cloudflare R2 yang privat; bucket ini khusus isi undangan.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if; -- local test database without Supabase Storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('undangan', 'undangan', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'audio/mpeg', 'audio/mp4', 'video/mp4'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists undangan_pemilik_lihat on storage.objects';
  execute $p$create policy undangan_pemilik_lihat on storage.objects for select to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_tulis on storage.objects';
  execute $p$create policy undangan_pemilik_tulis on storage.objects for insert to authenticated
    with check (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_ubah on storage.objects';
  execute $p$create policy undangan_pemilik_ubah on storage.objects for update to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))
    with check (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_hapus on storage.objects';
  execute $p$create policy undangan_pemilik_hapus on storage.objects for delete to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
end $$;


-- ===================== iPadBooth (produk/ipadbooth-acara/supabase/booth.sql)
-- iPadBooth Acara · Atelier Dua Kenari
-- Urutan (produk/LAPORAN-EKOSISTEM.md): undangan-digital/supabase/schema.sql → bersama/supabase/perangkat.sql → file ini.
-- Aman dijalankan ulang.
-- Prinsip (KONVENSI.md):
--  * Perangkat booth masuk dengan KODE PERANGKAT bersama (public.event_devices, dibuat pemilik lewat device_new()).
--  * Offline dulu: perangkat membuat sendiri id foto + kode bagikan, jadi QR bisa langsung diberikan sebelum
--    foto terunggah. Halaman hasil menampilkan "sedang dikirim" sampai baris fotonya ada.
--  * Tamu (anon) tidak menyentuh tabel; hanya fungsi di bawah. File ada di R2 lewat Edge Function bersama r2-sign
--    (folder events/<slug>/ipadbooth-acara/...).

create extension if not exists pgcrypto with schema extensions;

-- Versi lama file ini punya tabel sendiri booth_devices; sekarang memakai event_devices bersama.
drop function if exists public.booth_new_device(text,text), public.booth_pair(text,text), public.booth_event(text),
  public.booth_photo_add(text,uuid,text,text,text,text,timestamptz), public.booth_gallery(text,timestamptz),
  public.booth_boleh_unggah(text,text), public.booth_boleh_lihat(text,text), public.booth__device(text);

create table if not exists public.booth_photos (
  id uuid primary key,                  -- dibuat perangkat (offline)
  event_id uuid not null references public.events(id) on delete cascade,
  device_id uuid references public.event_devices(id) on delete set null,
  r2_key text not null unique,
  kind text not null check (kind in ('foto','video')),
  layout text not null check (layout ~ '^[a-z0-9]{2,20}$'),
  share_hash text not null,             -- sha256 kode bagikan di QR tamu
  status text not null default 'tampil' check (status in ('tampil','disembunyikan','dihapus')),
  delete_requested_at timestamptz,      -- tamu minta hapus lewat halaman hasil
  taken_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists booth_photos_event_time on public.booth_photos(event_id, created_at desc);
drop table if exists public.booth_devices cascade;  -- cascade: lepas FK lama dari booth_photos

-- ---------- Row Level Security ----------
alter table public.booth_photos enable row level security;
revoke all on public.booth_photos from anon;
drop policy if exists owner_booth_photos on public.booth_photos;
create policy owner_booth_photos on public.booth_photos for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- ---------- Bantuan internal ----------
create or replace function public.booth__sha(p text) returns text language sql immutable
set search_path = public, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;

-- Perangkat aktif dari kode perangkat bersama (aturan sama dengan device_event, plus id perangkatnya).
create or replace function public.booth__device(p_slug text, p_code text)
returns table(device_id uuid, event_id uuid) language sql stable security definer set search_path = public, extensions as $$
  select d.id, e.id from events e join event_devices d on d.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and not d.revoked
    and (d.produk is null or d.produk = 'ipadbooth-acara')
    and char_length(coalesce(p_code, '')) between 6 and 40 and d.code_hash = crypt(lower(p_code), d.code_hash)
  limit 1;
$$;

-- ---------- Perangkat booth ----------
-- Data acara untuk perangkat: tema dan pengaturan booth ikut events.config (sama dengan undangan).
create or replace function public.booth_event(p_slug text, p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', e.slug, 'style', e.style, 'config', e.config)
  from booth__device(p_slug, p_code) x join events e on e.id = x.event_id;
$$;

-- Catat foto setelah filenya masuk R2 (p_r2_key = key dari r2-sign). Idempoten: antrean offline boleh mengirim ulang.
create or replace function public.booth_photo_add(p_slug text, p_code text, p_id uuid, p_share text, p_r2_key text,
  p_kind text, p_layout text, p_taken_at timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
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
create or replace function public.booth_gallery(p_slug text, p_code text, p_since timestamptz default null)
returns table(id uuid, r2_key text, kind text, layout text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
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
create or replace function public.booth_slideshow(p_slug text, p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path = public as $$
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
create or replace function public.booth_photo_get(p_id uuid, p_share text)
returns jsonb language sql stable security definer set search_path = public as $$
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
create or replace function public.booth_photo_delete(p_id uuid, p_share text)
returns boolean language plpgsql security definer set search_path = public as $$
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
create or replace function public.booth_boleh_lihat(p_slug text, p_key text, p_files text[])
returns boolean language sql stable security definer set search_path = public as $$
  with f as (select distinct x from unnest(p_files) x),
       perangkat as (select exists (select 1 from booth__device(p_slug, p_key)) or device_event(p_slug, p_key, 'qr-digicam') is not null as ok)
  select coalesce(array_length(p_files, 1), 0) between 1 and 200
     and not exists (select 1 from f where x not like 'events/' || p_slug || '/ipadbooth-acara/%' or x like '%..%')
     and (select count(distinct p.r2_key) from booth_photos p join events e on e.id = p.event_id, perangkat
          where e.slug = p_slug and p.status = 'tampil' and p.r2_key in (select x from f)
            and (perangkat.ok or p.share_hash = booth__sha(p_key))) = (select count(*) from f);
$$;

revoke all on function public.booth__sha(text), public.booth__device(text,text) from public, anon, authenticated;
revoke all on function public.booth_boleh_lihat(text,text,text[]) from public, anon, authenticated;
grant execute on function public.booth_boleh_lihat(text,text,text[]) to service_role;
revoke all on function public.booth_event(text,text),
  public.booth_photo_add(text,text,uuid,text,text,text,text,timestamptz), public.booth_gallery(text,text,timestamptz),
  public.booth_photo_get(uuid,text), public.booth_photo_delete(uuid,text), public.booth_slideshow(text,timestamptz) from public;
grant execute on function public.booth_event(text,text),
  public.booth_photo_add(text,text,uuid,text,text,text,text,timestamptz), public.booth_gallery(text,text,timestamptz),
  public.booth_photo_get(uuid,text), public.booth_photo_delete(uuid,text), public.booth_slideshow(text,timestamptz) to anon, authenticated;


-- ===================== Buku Tamu Digital (produk/buku-tamu-digital/supabase/guestbook.sql)
-- Buku Tamu Digital Atelier Dua Kenari: tabel tambahan, Row Level Security, dan fungsi RPC.
-- Urutan: produk/undangan-digital/supabase/schema.sql -> produk/bersama/supabase/perangkat.sql -> file ini.
-- Tidak mengubah kolom tabel inti. Ucapan tetap di tabel `wishes` milik Undangan Digital.
-- Pengaturan per acara ada di events.config.guestbook = { "mode": "kenari"|"lampion"|"pohon", "approval": false }.
-- Paket yang dibeli: events.config.paket['buku-tamu-digital'] = { "pilihan": "tv"|"polaroid"|"meja-tamu", "tambahan": ["kapsul","cetak-buku","checkin"] }.
-- Tanpa paket itu, layanan tidak aktif untuk acara tersebut (KONVENSI: Paket). Fungsi di bawah memeriksanya di server.

create extension if not exists pgcrypto;

-- Ucapan yang sudah disetujui (dipakai hanya bila config.guestbook.approval = true).
create table if not exists public.guestbook_moderation (
  wish_id uuid primary key references public.wishes(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  approved_at timestamptz not null default now()
);

-- Kode moderasi untuk pengantin/kru (disimpan sebagai hash, bukan teks asli).
create table if not exists public.guestbook_keys (
  event_id uuid primary key references public.events(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now()
);

-- Polaroid + tanda tangan (tahap 4). File di R2: events/<slug>/buku-tamu-digital/<yyyy-mm-dd>/<id>.jpg
create table if not exists public.guestbook_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest text not null check (char_length(guest) between 1 and 60),
  r2_key text not null check (r2_key ~ '^events/[a-z0-9-]+/buku-tamu-digital/[0-9-]+/[a-z0-9-]+\.(jpg|png|webp)$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

-- Kapsul waktu (tahap 4): pesan dikirim ke pengantin pada tanggal tertentu.
create table if not exists public.time_capsule (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest text check (char_length(guest) between 1 and 60),
  pesan text not null check (char_length(pesan) between 2 and 1000),
  kirim_pada date not null,
  terkirim boolean not null default false,
  created_at timestamptz not null default now()
);

-- Check-in tamu di pintu masuk (tahap 4): satu baris per tamu undangan; avatar pixel-nya disambut di TV.
create table if not exists public.guestbook_checkins (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  at timestamptz not null default now(),
  unique (event_id, guest_id)
);

-- ---------- Row Level Security: tamu (anon) tidak menyentuh tabel; pemilik hanya acaranya sendiri ----------
alter table public.guestbook_moderation enable row level security;
alter table public.guestbook_keys       enable row level security;
alter table public.guestbook_entries    enable row level security;
alter table public.time_capsule         enable row level security;
alter table public.guestbook_checkins   enable row level security;
revoke all on public.guestbook_moderation, public.guestbook_keys, public.guestbook_entries, public.time_capsule, public.guestbook_checkins from anon;
drop policy if exists owner_gb_checkins on public.guestbook_checkins;
create policy owner_gb_checkins on public.guestbook_checkins for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_gb_moderation on public.guestbook_moderation;
create policy owner_gb_moderation on public.guestbook_moderation for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_gb_entries on public.guestbook_entries;
create policy owner_gb_entries on public.guestbook_entries for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_time_capsule on public.time_capsule;
create policy owner_time_capsule on public.time_capsule for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
-- guestbook_keys: tidak ada policy = tidak ada yang bisa membaca hash lewat API. Kode dibuat lewat guestbook_new_key().

-- ---------- Pemilik: buat kode moderasi (kode lama otomatis tidak berlaku) ----------
create or replace function public.guestbook_new_key(p_slug text)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; v_code text;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_code := lower(substr(translate(encode(gen_random_bytes(12), 'base64'), '+/=01lIoO', ''), 1, 10));
  insert into guestbook_keys(event_id, code_hash) values (v_event, crypt(v_code, gen_salt('bf')))
  on conflict (event_id) do update set code_hash = excluded.code_hash, created_at = now();
  return v_code;
end $$;

-- Acara dari slug + kode moderasi. Kode salah = null.
create or replace function public.gb_event_by_key(p_slug text, p_key text)
returns uuid language sql stable security definer set search_path = public, extensions as $$
  select e.id from events e join guestbook_keys k on k.event_id = e.id
  where e.slug = p_slug and e.status in ('live','archived')
    and char_length(coalesce(p_key, '')) between 6 and 40 and k.code_hash = crypt(lower(p_key), k.code_hash);
$$;

-- TV (gb_tv_feed): lihat bagian versi akhir di bawah.

-- ---------- Moderasi (pengantin/kru dengan kode) ----------
create or replace function public.gb_mod_list(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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

create or replace function public.gb_mod_set(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.gb_mod_approval(p_slug text, p_key text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('approval', coalesce(p_on, false)))
  where id = v_event;
end $$;

-- ---------- Buku tamu (flipbook/PDF/poster): semua ucapan yang tidak disembunyikan, urut waktu ----------
create or replace function public.gb_book(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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

revoke all on function public.guestbook_new_key(text), public.gb_event_by_key(text,text),
  public.gb_mod_list(text,text), public.gb_mod_set(text,text,uuid,text), public.gb_mod_approval(text,text,boolean), public.gb_book(text,text) from public, anon, authenticated;
-- Supabase memberi anon hak execute secara default, jadi dicabut eksplisit di atas lalu diberi lagi seperlunya.
grant execute on function public.gb_mod_list(text,text), public.gb_mod_set(text,text,uuid,text),
  public.gb_mod_approval(text,text,boolean), public.gb_book(text,text) to anon, authenticated;
grant execute on function public.guestbook_new_key(text) to authenticated;

-- =====================================================================================
-- Tahap 4: polaroid + tanda tangan, kapsul waktu, check-in. Perlu produk/bersama/supabase/perangkat.sql.
-- =====================================================================================

-- Tablet polaroid: simpan catatan foto yang sudah diunggah ke R2 lewat Edge Function r2-sign.
create or replace function public.gb_entry_add(p_slug text, p_device text, p_guest text, p_r2_key text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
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

create or replace function public.gb_mod_set_entry(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_action not in ('hide', 'show') then raise exception 'Aksi tidak dikenal'; end if;
  update guestbook_entries set hidden = (p_action = 'hide') where id = p_id and event_id = v_event;
  if not found then raise exception 'Foto tidak ditemukan'; end if;
end $$;

-- Kapsul waktu: tamu menulis pesan yang baru bisa dibuka pengantin di ulang tahun pernikahan pertama.
-- Pengiriman lewat WhatsApp oleh tim (manual): lihat gb_capsules_due().
create or replace function public.gb_capsule_submit(p_slug text, p_name text, p_text text, p_trap text)
returns date language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.gb_capsule_open(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
create or replace function public.gb_capsules_due(p_days int default 14)
returns table(slug text, names jsonb, kirim_pada date, jumlah bigint) language sql stable security definer set search_path = public as $$
  select e.slug, e.config->'names', min(t.kirim_pada), count(*)
  from time_capsule t join events e on e.id = t.event_id
  where e.owner = public.uid_masuk() and not t.terkirim and t.kirim_pada <= current_date + greatest(0, least(p_days, 366))
  group by e.slug, e.config->'names' order by 3;
$$;
create or replace function public.gb_capsule_mark_sent(p_slug text)
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  update time_capsule t set terkirim = true from events e
   where e.id = t.event_id and e.slug = p_slug and e.owner = public.uid_masuk() and not t.terkirim;
  get diagnostics n = row_count; return n;
end $$;

-- Check-in: tablet kru memindai QR/kode undangan tamu. Avatar pixel tamu lalu muncul di TV.
create or replace function public.gb_checkin(p_slug text, p_device text, p_code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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

revoke all on function public.gb_entry_add(text,text,text,text), public.gb_mod_set_entry(text,text,uuid,text),
  public.gb_capsule_submit(text,text,text,text), public.gb_capsule_open(text,text), public.gb_capsules_due(int),
  public.gb_capsule_mark_sent(text), public.gb_checkin(text,text,text) from public, anon, authenticated;
grant execute on function public.gb_entry_add(text,text,text,text), public.gb_mod_set_entry(text,text,uuid,text),
  public.gb_capsule_submit(text,text,text,text), public.gb_capsule_open(text,text), public.gb_checkin(text,text,text) to anon, authenticated;
grant execute on function public.gb_capsules_due(int), public.gb_capsule_mark_sent(text) to authenticated;
grant execute on function public.gb_event_by_key(text,text) to service_role;   -- untuk Edge Function r2-sign (mode GET)

-- Check-in tanpa QR: penerima tamu mengetik sebagian nama tamu undangan (maks 10 hasil).
create or replace function public.gb_guest_search(p_slug text, p_device text, p_q text)
returns table(code text, name text, checked_in boolean) language plpgsql stable security definer set search_path = public as $$
declare v_event uuid := device_event(p_slug, p_device, 'buku-tamu-digital');
begin
  if v_event is null then raise exception 'Kode perangkat salah'; end if;
  if not exists (select 1 from events where id = v_event and config #> '{paket,buku-tamu-digital,tambahan}' ? 'checkin') then raise exception 'Tidak termasuk paket'; end if;
  if char_length(btrim(coalesce(p_q, ''))) < 2 then return; end if;
  return query select g.code, g.name, exists (select 1 from guestbook_checkins c where c.guest_id = g.id)
    from guests g where g.event_id = v_event and g.name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%'
    order by g.name limit 10;
end $$;
revoke all on function public.gb_guest_search(text,text,text) from public, anon, authenticated;
grant execute on function public.gb_guest_search(text,text,text) to anon, authenticated;

-- =====================================================================================
-- FITUR-200 (Buku Tamu): sorotan pengantin, filter kata kasar, log moderasi, permintaan hapus data, pesan suara di buku.
-- gb_tv_feed, gb_mod_list, gb_mod_set, gb_mod_set_entry, gb_mod_approval, gb_book di bawah MENGGANTIKAN versi di atas.
-- =====================================================================================

-- 173. Ucapan pilihan pengantin (disorot di TV).
create table if not exists public.guestbook_highlights (
  wish_id uuid primary key references public.wishes(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  at timestamptz not null default now()
);
-- 20. Log aktivitas moderasi (siapa = "kode moderasi" atau "pemilik").
create table if not exists public.guestbook_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  actor text not null default 'kode moderasi',
  action text not null,
  target text,
  at timestamptz not null default now()
);
-- 8. Tamu minta datanya dihapus (ucapan, polaroid, kapsul). Tim/pengantin menindaklanjuti dari halaman moderasi.
create table if not exists public.guestbook_delete_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  what text not null check (what in ('ucapan', 'polaroid', 'kapsul', 'semua')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
alter table public.guestbook_highlights enable row level security;
alter table public.guestbook_log enable row level security;
alter table public.guestbook_delete_requests enable row level security;
revoke all on public.guestbook_highlights, public.guestbook_log, public.guestbook_delete_requests from anon;
drop policy if exists owner_gb_highlights on public.guestbook_highlights;
create policy owner_gb_highlights on public.guestbook_highlights for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_gb_log on public.guestbook_log;
create policy owner_gb_log on public.guestbook_log for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_gb_delreq on public.guestbook_delete_requests;
create policy owner_gb_delreq on public.guestbook_delete_requests for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- 165. Filter kata kasar: ucapan yang cocok tidak tampil di TV sampai disetujui/disorot pengantin.
-- shortcut: daftar kata sederhana (Indonesia + daerah umum); tambah kata di sini bila ada yang lolos.
create or replace function public.gb_kasar(p text) returns boolean language sql immutable set search_path = public as $$
  select lower(coalesce(p, '')) ~ '(^|[^a-z])(anjing|anjir|anjay|bangsat|bajingan|brengsek|kontol|memek|ngentot|entot|jancok|jancuk|cuk|asu|goblok|goblog|tolol|bego|idiot|babi|tai|taik|kampret|keparat|setan|sialan|pelacur|lonte|perek|fuck|shit|bitch)([^a-z]|$)';
$$;

create or replace function public.gb__log(p_event uuid, p_action text, p_target text) returns void
language sql volatile security definer set search_path = public as $$
  insert into guestbook_log(event_id, action, target) values (p_event, p_action, left(p_target, 200));
$$;

-- TV: + sorotan (star), kata kasar ditahan, jumlah tamu hadir (check-in).
-- KEAMANAN: undangan yang dikunci (pintu aktif atau mode Kunci) hanya mengirim ucapan & nama ke layar yang membawa kode perangkat acara ini.
drop function if exists public.gb_tv_feed(text, timestamptz);
create or replace function public.gb_tv_feed(p_slug text, p_since timestamptz default null, p_device text default null)
returns jsonb language sql stable security definer set search_path = public as $$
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
  select case when not exists (select 1 from acara) then null
    when exists (select 1 from events e join acara a on a.id = e.id where e.config #>> '{guestbook,mati,tv}' = 'true')   -- sakelar pemilik: layar istirahat, isi tidak dikirim
      then jsonb_build_object('now', now(), 'mati', true, 'kunci', false, 'items', '[]'::jsonb, 'hidden', '[]'::jsonb, 'arrivals', '[]'::jsonb, 'hadir', 0)
    else jsonb_build_object(
    'now', now(), 'kunci', not exists (select 1 from ev),
    'items', coalesce((select jsonb_agg(v order by v.at) from (select * from vis where at > coalesce(p_since, '-infinity') order by at limit 300) v), '[]'),
    'hidden', coalesce((select jsonb_agg(w.id) from (select w.id from wishes w join ev on ev.id = w.event_id where w.hidden limit 2000) w), '[]'),
    'arrivals', coalesce((select jsonb_agg(a order by a.at) from (
      select c.id, g.name, c.at from guestbook_checkins c join ev on ev.id = c.event_id join guests g on g.id = c.guest_id
      where c.at > greatest(coalesce(p_since, now() - interval '2 minutes'), now() - interval '10 minutes') order by c.at limit 50) a), '[]'),
    'hadir', (select count(*) from guestbook_checkins c join ev on ev.id = c.event_id)
  ) end;
$$;
revoke all on function public.gb_tv_feed(text,timestamptz,text) from public, anon, authenticated;
grant execute on function public.gb_tv_feed(text,timestamptz,text) to anon, authenticated;

create or replace function public.gb_mod_list(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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

create or replace function public.gb_mod_set(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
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

create or replace function public.gb_mod_set_entry(p_slug text, p_key text, p_id uuid, p_action text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_who text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_action not in ('hide', 'show') then raise exception 'Aksi tidak dikenal'; end if;
  update guestbook_entries set hidden = (p_action = 'hide') where id = p_id and event_id = v_event returning 'polaroid ' || guest into v_who;
  if v_who is null then raise exception 'Foto tidak ditemukan'; end if;
  perform gb__log(v_event, p_action, v_who);
end $$;

create or replace function public.gb_mod_approval(p_slug text, p_key text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('approval', coalesce(p_on, false)))
  where id = v_event;
  perform gb__log(v_event, case when p_on then 'approval-on' else 'approval-off' end, null);
end $$;

-- 8. Permintaan hapus dari tamu (tanpa akun). Jebakan anti-spam + maks 3 per 10 menit per nama.
create or replace function public.gb_delete_request(p_slug text, p_name text, p_what text, p_note text, p_trap text)
returns void language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.gb_mod_request_done(p_slug text, p_key text, p_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_who text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  update guestbook_delete_requests set done_at = now() where id = p_id and event_id = v_event and done_at is null returning name || ' (' || what || ')' into v_who;
  if v_who is null then raise exception 'Permintaan tidak ditemukan'; end if;
  perform gb__log(v_event, 'hapus-selesai', v_who);
end $$;

-- 170. Pesan suara di buku tamu: dibaca dari tabel Telepon Pesan Suara bila tabelnya sudah ada (tidak wajib).
create or replace function public.gb_book(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_voices jsonb := '[]';
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if to_regclass('public.audio_messages') is not null then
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

revoke all on function public.gb_kasar(text), public.gb__log(uuid,text,text), public.gb_delete_request(text,text,text,text,text),
  public.gb_mod_request_done(text,text,uuid) from public, anon, authenticated;
grant execute on function public.gb_delete_request(text,text,text,text,text), public.gb_mod_request_done(text,text,uuid) to anon, authenticated;

-- =====================================================================================
-- 176. Gambar tangan / stiker tamu: HANYA dari tablet berkode perangkat (keputusan chat utama), disimpan seperti polaroid.
-- Tersedia di paket pilihan "polaroid" (tablet sudah ada di acara).
-- =====================================================================================
alter table public.guestbook_entries add column if not exists kind text not null default 'polaroid';
do $$ begin
  alter table public.guestbook_entries add constraint guestbook_entries_kind check (kind in ('polaroid', 'gambar'));
exception when duplicate_object then null; end $$;

drop function if exists public.gb_entry_add(text,text,text,text);
create or replace function public.gb_entry_add(p_slug text, p_device text, p_guest text, p_r2_key text, p_kind text default 'polaroid')
returns uuid language plpgsql volatile security definer set search_path = public as $$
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
revoke all on function public.gb_entry_add(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.gb_entry_add(text,text,text,text,text) to anon, authenticated;

-- Daftar polaroid/gambar untuk moderasi (semua) dan buku (yang tidak disembunyikan); dipakai gb_mod_list & gb_book.
create or replace function public.gb__entries(p_event uuid, p_all boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.at), '[]') from (
    select id, guest as name, r2_key, kind, hidden, created_at as at from guestbook_entries
    where event_id = p_event and (p_all or not hidden)) x;
$$;
revoke all on function public.gb__entries(uuid, boolean) from public, anon, authenticated;


-- =====================================================================================
-- Meja Penerima Tamu (paket "The Welcome Table": pilihan buku-tamu-digital = "meja-tamu").
-- Tablet di meja depan: check-in tamu undangan / tamu tanpa undangan, jumlah orang, dan hadiah (foto + catatan).
-- Data hadiah PRIBADI: tamu & anon tidak bisa membaca; pemilik lewat RLS (events.owner); pengantin lewat kode moderasi.
-- Nominal amplop hanya disimpan bila events.config.guestbook.catat_nominal = true (keputusan klien).
-- =====================================================================================
alter table public.guestbook_checkins alter column guest_id drop not null;
alter table public.guestbook_checkins add column if not exists nama text check (char_length(nama) between 1 and 80);
alter table public.guestbook_checkins add column if not exists asal text check (asal in ('keluarga', 'kantor', 'teman', 'lainnya'));
alter table public.guestbook_checkins add column if not exists pax smallint not null default 1 check (pax between 1 and 50);
alter table public.guestbook_checkins add column if not exists perangkat_id uuid references public.event_devices(id) on delete set null;
do $$ begin
  alter table public.guestbook_checkins add constraint guestbook_checkins_siapa check (guest_id is not null or nama is not null);
exception when duplicate_object then null; end $$;

create table if not exists public.guestbook_gifts (
  id uuid primary key default gen_random_uuid(),          -- dibuat tablet (antrean offline: kirim ulang tidak dobel)
  event_id uuid not null references public.events(id) on delete cascade,
  checkin_id uuid not null references public.guestbook_checkins(id) on delete cascade,
  jenis text not null check (jenis in ('amplop', 'kado', 'transfer', 'lainnya')),
  r2_key text,                                           -- foto hadiah (opsional)
  catatan text check (char_length(catatan) <= 300),
  nominal bigint check (nominal >= 0),                   -- rupiah, opsional
  perangkat_id uuid references public.event_devices(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists guestbook_gifts_checkin on public.guestbook_gifts(checkin_id);
alter table public.guestbook_gifts enable row level security;
revoke all on public.guestbook_gifts from anon;
drop policy if exists owner_gb_gifts on public.guestbook_gifts;
create policy owner_gb_gifts on public.guestbook_gifts for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- Acara + perangkat dari kode perangkat, hanya untuk acara live berpaket meja-tamu.
create or replace function public.gb__meja(p_slug text, p_device text, out v_event uuid, out v_device uuid)
language plpgsql stable security definer set search_path = public, extensions as $$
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
create or replace function public.gb_guest_search(p_slug text, p_device text, p_q text)
returns table(code text, name text, checked_in boolean) language plpgsql stable security definer set search_path = public as $$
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
create or replace function public.gb_meja_catat(p_slug text, p_device text, p_id uuid, p_code text, p_nama text, p_asal text, p_pax int)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.gb_meja_hadiah(p_slug text, p_device text, p_id uuid, p_checkin uuid, p_jenis text, p_r2_key text, p_catatan text, p_nominal bigint)
returns uuid language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.gb_meja_rekap(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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

revoke all on function public.gb__meja(text,text), public.gb_meja_catat(text,text,uuid,text,text,text,int),
  public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint), public.gb_meja_rekap(text,text),
  public.gb_guest_search(text,text,text) from public, anon, authenticated;
grant execute on function public.gb_meja_catat(text,text,uuid,text,text,text,int), public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint),
  public.gb_meja_rekap(text,text), public.gb_guest_search(text,text,text) to anon, authenticated;

-- =====================================================================================
-- Ekosistem (10 Des 2026): halaman pengantin (kode moderasi) menautkan ke Serah Terima begitu kenangan siap.
-- Token Serah Terima tetap butuh PIN untuk membuka isinya; yang dibuka di sini hanya alamatnya.
-- =====================================================================================
create or replace function public.gb_serah(p_slug text, p_key text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key); v_token text;
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if to_regclass('public.deliveries') is null then return null; end if;   -- produk Serah Terima belum dipasang
  execute $q$select token from deliveries where event_id = $1 and status = 'ready'$q$ into v_token using v_event;
  return v_token;
end $$;
revoke all on function public.gb_serah(text,text) from public, anon, authenticated;
grant execute on function public.gb_serah(text,text) to anon, authenticated;

-- =====================================================================================
-- Penerima tamu banyak pos + pengaman lengkap (pemilik 20-22 Des 2026). Rancangan: RANCANGAN/kenari/buku-tamu/
-- SKETSA-TAHAP-1-HP-USHER.md dan PENGAMAN-LENGKAP-POS.md. Kolom/tabel baru hanya milik buku tamu (bukan events/guests).
-- * Pos dari label perangkat ("Pos A", "Pos B2"); nomor stempel hadiah A-38; mode Santai/Private; pihak tamu.
-- * QR pos (event_devices.produk = 'buku-tamu-pos') BUKAN kunci: hanya untuk mendaftarkan HP. HP baru bekerja setelah
--   pemilik menyetujui (satu ketuk), bisa dicabut, dan QR hanya berlaku H-1 12.00 s.d. H+1 06.00 WITA.
-- * Catatan akses (gb_log) dan hapus otomatis sesudah batas simpan pilihan klien (30/60/90 hari).
-- =====================================================================================
alter table public.guestbook_checkins add column if not exists pihak text check (pihak in ('pria', 'wanita', 'keluarga', 'teman'));
alter table public.guestbook_checkins add column if not exists izin boolean not null default false;   -- mode Private: diizinkan tuan rumah
alter table public.guestbook_gifts add column if not exists nomor text check (nomor ~ '^[A-D][1-9]?-[0-9]{1,4}$');
create unique index if not exists guestbook_gifts_nomor on public.guestbook_gifts(event_id, nomor) where nomor is not null;

-- HP kru yang mendaftar lewat QR pos. Kunci HP dibuat di HP (128 bit acak); server hanya menyimpan sha256-nya.
create table if not exists public.gb_hp (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  pos_id uuid not null references public.event_devices(id) on delete cascade,
  rahasia text not null unique,
  nama text not null check (char_length(nama) between 1 and 40),
  status text not null default 'menunggu' check (status in ('menunggu', 'disetujui', 'dicabut')),
  dibuat timestamptz not null default now(),
  diatur timestamptz,
  terakhir timestamptz
);
alter table public.gb_hp enable row level security;
revoke all on public.gb_hp from anon, authenticated;
alter table public.guestbook_checkins add column if not exists hp_id uuid references public.gb_hp(id) on delete set null;
alter table public.guestbook_gifts add column if not exists hp_id uuid references public.gb_hp(id) on delete set null;

-- Catatan akses: siapa (HP/pemilik) melakukan apa, kapan. Dibaca pemilik lewat gb_hp_list.
create table if not exists public.gb_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  hp_id uuid references public.gb_hp(id) on delete set null,
  nama text,
  aksi text not null check (aksi in ('daftar', 'setujui', 'cabut', 'cari', 'catat', 'hadiah', 'hapus')),
  at timestamptz not null default now()
);
create index if not exists gb_log_hp on public.gb_log(hp_id, aksi, at);
alter table public.gb_log enable row level security;
revoke all on public.gb_log from anon, authenticated;

-- Foto hadiah yang datanya sudah dihapus: menunggu r2-sign (mode "bersihkan", login pemilik) menghapus filenya di R2.
create table if not exists public.gb_hapus_r2 (
  r2_key text primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  at timestamptz not null default now()
);
alter table public.gb_hapus_r2 enable row level security;
revoke all on public.gb_hapus_r2 from anon, authenticated;

-- Pos perangkat dari labelnya: "Pos A" -> A, "Pos B2" -> B2.
create or replace function public.gb__pos(p_label text) returns text language sql immutable as $$
  select upper((regexp_match(coalesce(p_label, ''), '^\s*pos\s+([a-d][1-9]?)\M', 'i'))[1]);
$$;

-- QR pos berlaku H-1 12.00 sampai H+1 06.00 WITA. Tanpa tanggal acara = tidak berlaku (gagal tertutup).
create or replace function public.gb__jendela(p_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select now() between (left(config->>'date', 10)::date::timestamp at time zone 'Asia/Makassar') - interval '12 hours'
                                     and (left(config->>'date', 10)::date::timestamp at time zone 'Asia/Makassar') + interval '30 hours'
                   from events where id = p_event and config->>'date' ~ '^\d{4}-\d{2}-\d{2}'), false);
$$;

-- Penjaga semua fungsi HP usher. Kode tablet umum (produk kosong/buku-tamu-digital) bekerja seperti dulu;
-- kode QR pos wajib HP yang disetujui, belum dicabut, dan masih dalam jendela waktu acara.
create or replace function public.gb__usher(p_slug text, p_device text, p_hp text, p_paket_meja boolean default true,
  out v_event uuid, out v_device uuid, out v_hp uuid, out v_nama text)
language plpgsql volatile security definer set search_path = public, extensions as $$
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
create or replace function public.gb_hp_daftar(p_slug text, p_kode text, p_hp text, p_nama text)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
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
create or replace function public.gb_hp_status(p_slug text, p_kode text, p_hp text)
returns text language sql stable security definer set search_path = public, extensions as $$
  select h.status from gb_hp h join event_devices d on d.id = h.pos_id join events e on e.id = h.event_id
  where e.slug = p_slug and coalesce(p_hp, '') ~ '^[a-f0-9]{32}$' and h.rahasia = encode(digest(p_hp, 'sha256'), 'hex')
    and char_length(coalesce(p_kode, '')) between 6 and 40 and d.code_hash = crypt(lower(p_kode), d.code_hash);
$$;

-- r2-sign (unggah foto hadiah dari HP usher): boleh hanya bila HP disetujui & dalam jendela waktu.
create or replace function public.gb_hp_boleh(p_slug text, p_kode text, p_hp text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  perform gb__usher(p_slug, p_kode, p_hp);
  return true;
exception when others then return false;
end $$;

-- Pemilik (login): daftar HP kru + 150 catatan akses terakhir untuk acaranya.
create or replace function public.gb_hp_list(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_event uuid;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  return jsonb_build_object(
    'hp', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'nama', h.nama, 'pos', gb__pos(d.label), 'status', h.status,
            'dibuat', h.dibuat, 'terakhir', h.terakhir) order by h.status <> 'menunggu', h.dibuat desc)
          from gb_hp h join event_devices d on d.id = h.pos_id where h.event_id = v_event), '[]'),
    'log', coalesce((select jsonb_agg(x order by x.at desc) from (select l.aksi, l.nama, l.at from gb_log l where l.event_id = v_event order by l.at desc limit 150) x), '[]'));
end $$;

-- Pemilik: setujui atau cabut satu HP (satu ketuk).
create or replace function public.gb_hp_atur(p_id uuid, p_status text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid; v_nama text;
begin
  if p_status not in ('disetujui', 'dicabut') then raise exception 'Status tidak valid'; end if;
  select h.event_id, h.nama into v_event, v_nama from gb_hp h join events e on e.id = h.event_id where h.id = p_id and e.owner = public.uid_masuk();
  if v_event is null then raise exception 'HP tidak ditemukan'; end if;
  update gb_hp set status = p_status, diatur = now() where id = p_id;
  insert into gb_log(event_id, hp_id, nama, aksi) values (v_event, p_id, v_nama, case when p_status = 'disetujui' then 'setujui' else 'cabut' end);
  return p_status;
end $$;

-- Info awal HP usher: pos, mode tamu, nomor stempel terbesar pos ini.
drop function if exists public.gb_meja_info(text,text);
create or replace function public.gb_meja_info(p_slug text, p_device text, p_hp text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare m record; v_pos text;
begin
  select * into m from gb__usher(p_slug, p_device, p_hp);
  select gb__pos(label) into v_pos from event_devices where id = m.v_device;
  return jsonb_build_object('pos', v_pos, 'nama', m.v_nama,
    'mode', case when (select config #>> '{guestbook,mode_tamu}' from events where id = m.v_event) = 'private' then 'private' else 'santai' end,
    'nomor', coalesce((select max(split_part(nomor, '-', 2)::int) from guestbook_gifts where event_id = m.v_event and split_part(nomor, '-', 1) = v_pos), 0));
end $$;

-- Cari nama tamu undangan. Kode QR pos: HP disetujui, maksimal 8 nama, 30 pencarian per menit per HP, tercatat.
drop function if exists public.gb_guest_search(text,text,text);
create or replace function public.gb_guest_search(p_slug text, p_device text, p_q text, p_hp text default null)
returns table(code text, name text, checked_in boolean) language plpgsql volatile security definer set search_path = public as $$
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

drop function if exists public.gb_meja_catat(text,text,uuid,text,text,text,int);
drop function if exists public.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean);
create or replace function public.gb_meja_catat(p_slug text, p_device text, p_id uuid, p_code text, p_nama text, p_asal text, p_pax int,
  p_pihak text default null, p_izin boolean default false, p_hp text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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

drop function if exists public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint);
drop function if exists public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text);
create or replace function public.gb_meja_hadiah(p_slug text, p_device text, p_id uuid, p_checkin uuid, p_jenis text, p_r2_key text, p_catatan text, p_nominal bigint,
  p_nomor text default null, p_hp text default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.gb_meja_rekap(p_slug text, p_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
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
create or replace function public.gb_mod_mode_tamu(p_slug text, p_key text, p_mode text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_mode not in ('santai', 'private') then raise exception 'Mode tidak valid'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('mode_tamu', p_mode)) where id = v_event;
  return p_mode;
end $$;
create or replace function public.gb_mod_hapus_hari(p_slug text, p_key text, p_hari int)
returns int language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_hari not in (30, 60, 90) then raise exception 'Pilihan tidak valid'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('hapus_hari', p_hari)) where id = v_event;
  return p_hari;
end $$;

-- Hapus otomatis (pemilik login; dipanggil dasbor & halaman HP kru): acara yang sudah lewat batas simpan -> data meja,
-- HP kru, catatan akses dihapus; foto hadiah masuk antrean gb_hapus_r2 untuk dihapus r2-sign. Hasil: jumlah check-in yang dihapus.
create or replace function public.gb_bersihkan() returns int language plpgsql volatile security definer set search_path = public as $$
declare v_ev record; v_n int := 0; v_k int;
begin
  for v_ev in select e.id from events e where e.owner = public.uid_masuk() and e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}'
      and left(e.config->>'date', 10)::date + coalesce(nullif(e.config #>> '{guestbook,hapus_hari}', '')::int, 90) < (now() at time zone 'Asia/Makassar')::date loop
    insert into gb_hapus_r2(r2_key, event_id) select r2_key, event_id from guestbook_gifts where event_id = v_ev.id and r2_key is not null on conflict do nothing;
    delete from guestbook_gifts where event_id = v_ev.id;
    delete from guestbook_checkins where event_id = v_ev.id;
    get diagnostics v_k = row_count; v_n := v_n + v_k;
    delete from gb_log where event_id = v_ev.id;
    delete from gb_hp where event_id = v_ev.id;
    if to_regclass('public.gb_catatan_riwayat') is not null then   -- catatan yang dihapus/diubah pemilik ikut batas simpan, foto hadiahnya juga
      insert into gb_hapus_r2(r2_key, event_id) select distinct x ->> 'r2_key', r.event_id from gb_catatan_riwayat r, jsonb_array_elements(coalesce(r.sebelum -> 'hadiah', '[]')) x
        where r.event_id = v_ev.id and r.aksi = 'hapus' and x ->> 'r2_key' is not null on conflict do nothing;
      delete from gb_catatan_riwayat where event_id = v_ev.id;
    end if;
  end loop;
  return v_n;
end $$;
create or replace function public.gb_hapus_r2_ambil() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(r.r2_key order by r.at), '{}') from (select h.r2_key, h.at from gb_hapus_r2 h join events e on e.id = h.event_id where e.owner = public.uid_masuk() limit 200) r;
$$;
create or replace function public.gb_hapus_r2_selesai(p_keys text[]) returns int language plpgsql volatile security definer set search_path = public as $$
declare v int;
begin
  delete from gb_hapus_r2 h using events e where e.id = h.event_id and e.owner = public.uid_masuk() and h.r2_key = any(p_keys);
  get diagnostics v = row_count; return v;
end $$;

revoke all on function public.gb__pos(text), public.gb__jendela(uuid), public.gb__usher(text,text,text,boolean), public.gb_hp_daftar(text,text,text,text),
  public.gb_hp_status(text,text,text), public.gb_hp_boleh(text,text,text), public.gb_hp_list(text), public.gb_hp_atur(uuid,text),
  public.gb_meja_info(text,text,text), public.gb_guest_search(text,text,text,text), public.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean,text),
  public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text,text), public.gb_meja_rekap(text,text), public.gb_mod_mode_tamu(text,text,text),
  public.gb_mod_hapus_hari(text,text,int), public.gb_bersihkan(), public.gb_hapus_r2_ambil(), public.gb_hapus_r2_selesai(text[]) from public, anon, authenticated;
grant execute on function public.gb_hp_daftar(text,text,text,text), public.gb_hp_status(text,text,text), public.gb_meja_info(text,text,text),
  public.gb_guest_search(text,text,text,text), public.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean,text),
  public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text,text), public.gb_meja_rekap(text,text), public.gb_mod_mode_tamu(text,text,text),
  public.gb_mod_hapus_hari(text,text,int) to anon, authenticated;
grant execute on function public.gb_hp_list(text), public.gb_hp_atur(uuid,text), public.gb_bersihkan(), public.gb_hapus_r2_ambil(), public.gb_hapus_r2_selesai(text[]) to authenticated;
grant execute on function public.gb_hp_boleh(text,text,text) to service_role;   -- r2-sign

-- =====================================================================================
-- Pemilik mandiri (29 Des 2026): pemilik membetulkan, menghapus, mengembalikan catatan tamu & hadiah, menempel catatan
-- kertas, dan menyalakan/mematikan fitur per acara dari dasbor. Rancangan: RANCANGAN/pemilik-mandiri/buku-tamu.md.
-- * "Hapus" memindahkan baris ke gb_catatan_riwayat, jadi rekap, TV, undian, dan Serah Terima otomatis mengabaikannya.
-- * KEAMANAN: riwayat ini terpisah dari public.riwayat karena berisi hadiah & nominal; staf boleh membuka riwayat umum.
--   Semua fungsi memeriksa pemilik acara dengan login dua langkah (uid_masuk). Tabelnya tidak terbaca langsung.
-- =====================================================================================
create table if not exists public.gb_catatan_riwayat (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  aksi text not null check (aksi in ('ubah', 'hapus', 'tempel')),
  jenis text not null check (jenis in ('hadir', 'hadiah')),
  baris uuid,
  nama text,                                              -- nama tamu saat itu, untuk ditampilkan
  sebelum jsonb,                                          -- ubah: kolom lama; hapus: {hadir, hadiah: [..]}
  sesudah jsonb,                                          -- ubah: kolom baru; tempel: {hadir: [id], hadiah: [id]}
  dibuat timestamptz not null default now(),
  dikembalikan timestamptz
);
create index if not exists gb_catatan_riwayat_acara on public.gb_catatan_riwayat(event_id, id desc);
alter table public.gb_catatan_riwayat enable row level security;
revoke all on public.gb_catatan_riwayat from anon, authenticated;

create or replace function public.gb__milik(p_event uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_event is null or not exists (select 1 from events where id = p_event and owner = public.uid_masuk()) then raise exception 'Catatan tidak ditemukan'; end if;
end $$;

-- Menulis kolom yang diizinkan saja. Dipakai Ubah dan Kembalikan.
create or replace function public.gb__catatan_tulis(p_event uuid, p_jenis text, p_id uuid, p_isi jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare k text; v_guest uuid; v_nominal numeric;
begin
  for k in select jsonb_object_keys(p_isi) loop
    if not (k = any(case p_jenis when 'hadir' then array['nama', 'asal', 'pax', 'pihak'] else array['jenis', 'catatan', 'nominal', 'nomor', 'checkin_id'] end)) then raise exception 'Kolom tidak dikenal'; end if;
  end loop;
  if p_jenis = 'hadir' then
    select guest_id into v_guest from guestbook_checkins where id = p_id and event_id = p_event;
    if not found then raise exception 'Catatan ini sudah dihapus. Kembalikan yang dihapus dulu.'; end if;
    if p_isi ? 'nama' and v_guest is not null then raise exception 'Nama tamu undangan diubah di Daftar tamu'; end if;
    if p_isi ? 'nama' and char_length(btrim(coalesce(p_isi ->> 'nama', ''))) not between 1 and 80 then raise exception 'Nama tidak valid'; end if;
    if p_isi ? 'pax' and coalesce(p_isi ->> 'pax', '') !~ '^([1-9]|[1-4][0-9]|50)$' then raise exception 'Jumlah orang 1 sampai 50'; end if;
    if p_isi ->> 'asal' is not null and p_isi ->> 'asal' not in ('keluarga', 'kantor', 'teman', 'lainnya') then raise exception 'Asal tidak valid'; end if;
    if p_isi ->> 'pihak' is not null and p_isi ->> 'pihak' not in ('pria', 'wanita', 'keluarga', 'teman') then raise exception 'Pihak tidak valid'; end if;
    update guestbook_checkins set nama = case when p_isi ? 'nama' then btrim(p_isi ->> 'nama') else nama end, asal = case when p_isi ? 'asal' then p_isi ->> 'asal' else asal end,
      pax = case when p_isi ? 'pax' then (p_isi ->> 'pax')::int else pax end, pihak = case when p_isi ? 'pihak' then p_isi ->> 'pihak' else pihak end where id = p_id;
  else
    if not exists (select 1 from guestbook_gifts where id = p_id and event_id = p_event) then raise exception 'Catatan ini sudah dihapus. Kembalikan yang dihapus dulu.'; end if;
    if p_isi ? 'jenis' and coalesce(p_isi ->> 'jenis', '') not in ('amplop', 'kado', 'transfer', 'lainnya') then raise exception 'Jenis tidak valid'; end if;
    if char_length(coalesce(p_isi ->> 'catatan', '')) > 300 then raise exception 'Catatan terlalu panjang'; end if;
    if p_isi ->> 'nominal' is not null then
      if p_isi ->> 'nominal' !~ '^[0-9]{1,12}$' then raise exception 'Nominal tidak valid'; end if;
      v_nominal := (p_isi ->> 'nominal')::numeric;
    end if;
    if p_isi ->> 'nomor' is not null then
      if p_isi ->> 'nomor' !~ '^[A-D][1-9]?-[0-9]{1,4}$' then raise exception 'Nomor hadiah tidak valid'; end if;
      if exists (select 1 from guestbook_gifts where event_id = p_event and nomor = p_isi ->> 'nomor' and id <> p_id) then raise exception 'Nomor hadiah sudah dipakai'; end if;
    end if;
    if p_isi ? 'checkin_id' and not exists (select 1 from guestbook_checkins where event_id = p_event and id::text = p_isi ->> 'checkin_id') then raise exception 'Tamu tidak ditemukan'; end if;
    update guestbook_gifts set jenis = case when p_isi ? 'jenis' then p_isi ->> 'jenis' else jenis end, catatan = case when p_isi ? 'catatan' then nullif(btrim(p_isi ->> 'catatan'), '') else catatan end,
      nominal = case when p_isi ? 'nominal' then v_nominal::bigint else nominal end, nomor = case when p_isi ? 'nomor' then p_isi ->> 'nomor' else nomor end,
      checkin_id = case when p_isi ? 'checkin_id' then (p_isi ->> 'checkin_id')::uuid else checkin_id end where id = p_id;
  end if;
end $$;

-- p_lama = isi yang sedang dilihat pemilik; berbeda dengan isi sekarang = ada HP lain yang mengubah lebih dulu.
create or replace function public.gb_catatan_ubah(p_jenis text, p_id uuid, p_lama jsonb, p_isi jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid; v_baris jsonb; v_baru jsonb; v_nama text;
begin
  if p_jenis = 'hadir' then select event_id, to_jsonb(c) into v_event, v_baris from guestbook_checkins c where id = p_id for update;
  elsif p_jenis = 'hadiah' then select event_id, to_jsonb(h) into v_event, v_baris from guestbook_gifts h where id = p_id for update;
  end if;
  perform gb__milik(v_event);
  if jsonb_typeof(p_isi) is distinct from 'object' or p_isi = '{}' then raise exception 'Tidak ada yang diubah'; end if;
  if not (v_baris @> coalesce(p_lama, '{}')) then raise exception 'Catatan ini baru diubah dari HP lain. Muat ulang dulu.'; end if;
  perform gb__catatan_tulis(v_event, p_jenis, p_id, p_isi);
  if p_jenis = 'hadir' then select to_jsonb(c) into v_baru from guestbook_checkins c where id = p_id; else select to_jsonb(h) into v_baru from guestbook_gifts h where id = p_id; end if;
  select coalesce(g.name, c.nama) into v_nama from guestbook_checkins c left join guests g on g.id = c.guest_id where c.id = case p_jenis when 'hadir' then p_id else (v_baru ->> 'checkin_id')::uuid end;
  insert into gb_catatan_riwayat(event_id, aksi, jenis, baris, nama, sebelum, sesudah)
    select v_event, 'ubah', p_jenis, p_id, v_nama, jsonb_object_agg(k, v_baris -> k), jsonb_object_agg(k, v_baru -> k) from jsonb_object_keys(p_isi) k;
end $$;

-- Menghapus tamu ikut membawa hadiahnya; keduanya kembali bersama lewat Kembalikan.
create or replace function public.gb_catatan_hapus(p_jenis text, p_id uuid) returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid; v_isi jsonb; v_nama text; v_checkin uuid; v_id bigint;
begin
  if p_jenis = 'hadir' then
    select event_id, id into v_event, v_checkin from guestbook_checkins where id = p_id for update;
  elsif p_jenis = 'hadiah' then
    select event_id, checkin_id into v_event, v_checkin from guestbook_gifts where id = p_id for update;
  end if;
  perform gb__milik(v_event);
  select coalesce(g.name, c.nama) into v_nama from guestbook_checkins c left join guests g on g.id = c.guest_id where c.id = v_checkin;
  if p_jenis = 'hadir' then
    select jsonb_build_object('hadir', to_jsonb(c), 'hadiah', coalesce((select jsonb_agg(to_jsonb(h) order by h.created_at) from guestbook_gifts h where h.checkin_id = c.id), '[]')) into v_isi from guestbook_checkins c where id = p_id;
    delete from guestbook_checkins where id = p_id;       -- hadiahnya ikut (on delete cascade), salinannya sudah di atas
  else
    select jsonb_build_object('hadiah', jsonb_build_array(to_jsonb(h))) into v_isi from guestbook_gifts h where id = p_id;
    delete from guestbook_gifts where id = p_id;
  end if;
  insert into gb_catatan_riwayat(event_id, aksi, jenis, baris, nama, sebelum) values (v_event, 'hapus', p_jenis, p_id, v_nama, v_isi) returning id into v_id;
  return v_id;
end $$;

create or replace function public.gb_catatan_kembalikan(p_id bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r gb_catatan_riwayat; c guestbook_checkins; h guestbook_gifts; x jsonb; v uuid;
begin
  select * into r from gb_catatan_riwayat where id = p_id for update;
  perform gb__milik(r.event_id);
  if r.dikembalikan is not null then raise exception 'Sudah dikembalikan'; end if;
  if r.aksi = 'ubah' then
    perform gb__catatan_tulis(r.event_id, r.jenis, r.baris, r.sebelum);
  elsif r.aksi = 'tempel' then
    for v in select e::uuid from jsonb_array_elements_text(r.sesudah -> 'hadiah') e loop
      if exists (select 1 from guestbook_gifts where id = v) then perform gb_catatan_hapus('hadiah', v); end if;
    end loop;
    for v in select e::uuid from jsonb_array_elements_text(r.sesudah -> 'hadir') e loop
      if exists (select 1 from guestbook_checkins where id = v) then perform gb_catatan_hapus('hadir', v); end if;
    end loop;
  else
    if r.jenis = 'hadir' then
      c := jsonb_populate_record(null::guestbook_checkins, r.sebelum -> 'hadir');
      if c.guest_id is not null and not exists (select 1 from guests where id = c.guest_id) then c.guest_id := null; c.nama := left(coalesce(r.nama, 'Tamu'), 80); end if;
      if exists (select 1 from guestbook_checkins where event_id = r.event_id and (id = c.id or guest_id = c.guest_id)) then raise exception 'Tamu ini sudah tercatat lagi. Hapus catatan barunya dulu.'; end if;
      if not exists (select 1 from event_devices where id = c.perangkat_id) then c.perangkat_id := null; end if;
      if not exists (select 1 from gb_hp where id = c.hp_id) then c.hp_id := null; end if;
      insert into guestbook_checkins select c.*;
    end if;
    for x in select * from jsonb_array_elements(r.sebelum -> 'hadiah') loop
      h := jsonb_populate_record(null::guestbook_gifts, x);
      if not exists (select 1 from guestbook_checkins where id = h.checkin_id) then raise exception 'Tamunya juga terhapus. Kembalikan tamunya dulu.'; end if;
      if exists (select 1 from guestbook_gifts where event_id = r.event_id and nomor = h.nomor) then raise exception 'Nomor hadiah % sudah dipakai catatan lain', h.nomor; end if;
      if not exists (select 1 from event_devices where id = h.perangkat_id) then h.perangkat_id := null; end if;
      if not exists (select 1 from gb_hp where id = h.hp_id) then h.hp_id := null; end if;
      insert into guestbook_gifts select h.*;
    end loop;
  end if;
  update gb_catatan_riwayat set dikembalikan = now() where id = r.id;
end $$;

create or replace function public.gb_catatan_daftar(p_event uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform gb__milik(p_event);
  return coalesce((select jsonb_agg(to_jsonb(x) - 'event_id' order by x.id desc) from (select * from gb_catatan_riwayat where event_id = p_event order by id desc limit 300) x), '[]');
end $$;

-- Tempel catatan kertas (dari Excel). Satu transaksi: semua masuk atau tidak sama sekali. Id dibuat HP: kirim ulang tidak dobel.
-- p_baris: [{id, guest_id?, nama?, pax, asal?, pihak?, hadiah?: {id, jenis, nominal?, catatan?, nomor?}}]
create or replace function public.gb_tempel(p_event uuid, p_baris jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare b jsonb; v_id uuid; v_ada uuid; v_guest uuid; v_hadiah uuid; v_tamu uuid[] := '{}'; v_kado uuid[] := '{}'; v_at timestamptz; i int := 0;
begin
  perform gb__milik(p_event);
  if jsonb_typeof(p_baris) is distinct from 'array' or jsonb_array_length(p_baris) not between 1 and 500 then raise exception 'Tempel 1 sampai 500 baris'; end if;
  -- jam pada hari acara; tidak pernah "baru saja", supaya TV tidak menyambut tamu dari kertas
  select least(case when config ->> 'date' ~ '^\d{4}-\d{2}-\d{2}T' then (config ->> 'date')::timestamptz else now() end, now() - interval '15 minutes') into v_at from events where id = p_event;
  for b in select * from jsonb_array_elements(p_baris) loop
    i := i + 1;
    begin
      v_id := (b ->> 'id')::uuid; v_guest := (b ->> 'guest_id')::uuid; v_ada := null;
      if v_id is null then raise exception 'Id tidak valid'; end if;
      if coalesce(b ->> 'pax', '1') !~ '^([1-9]|[1-4][0-9]|50)$' then raise exception 'Jumlah orang 1 sampai 50'; end if;
      if v_guest is not null then
        if not exists (select 1 from guests where id = v_guest and event_id = p_event) then raise exception 'Tamu tidak ditemukan'; end if;
        select id into v_ada from guestbook_checkins where event_id = p_event and guest_id = v_guest;   -- sudah hadir: hadiahnya ditambahkan ke catatan yang ada
      else
        if char_length(btrim(coalesce(b ->> 'nama', ''))) not between 1 and 80 then raise exception 'Nama tidak valid'; end if;
        select id into v_ada from guestbook_checkins where event_id = p_event and id = v_id;
      end if;
      if v_ada is null then
        insert into guestbook_checkins(id, event_id, guest_id, nama, asal, pax, pihak, izin, at)
          values (v_id, p_event, v_guest, case when v_guest is null then btrim(b ->> 'nama') end, b ->> 'asal', coalesce(b ->> 'pax', '1')::int, b ->> 'pihak', true, v_at);
        v_ada := v_id; v_tamu := v_tamu || v_id;
      end if;
      if jsonb_typeof(b -> 'hadiah') = 'object' then
        v_hadiah := (b #>> '{hadiah,id}')::uuid;
        if v_hadiah is null then raise exception 'Id tidak valid'; end if;
        if not exists (select 1 from guestbook_gifts where id = v_hadiah and event_id = p_event) then
          insert into guestbook_gifts(id, event_id, checkin_id, jenis, created_at) values (v_hadiah, p_event, v_ada, 'lainnya', v_at);
          perform gb__catatan_tulis(p_event, 'hadiah', v_hadiah, (b -> 'hadiah') - 'id');
          v_kado := v_kado || v_hadiah;
        end if;
      end if;
    exception when others then
      raise exception 'Baris %: %', i, case when sqlstate = 'P0001' then sqlerrm else 'isinya belum benar' end;
    end;
  end loop;
  if cardinality(v_tamu) + cardinality(v_kado) > 0 then
    insert into gb_catatan_riwayat(event_id, aksi, jenis, sesudah) values (p_event, 'tempel', 'hadir', jsonb_build_object('hadir', to_jsonb(v_tamu), 'hadiah', to_jsonb(v_kado)));
  end if;
  return jsonb_build_object('tamu', cardinality(v_tamu), 'hadiah', cardinality(v_kado));
end $$;

-- Sakelar & setelan Buku Tamu per acara. Digabung di server, jadi dua HP yang mengubah hal berbeda tidak saling menimpa.
create or replace function public.gb_atur(p_event uuid, p_ubah jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare k text; v jsonb; v_hasil jsonb;
begin
  perform gb__milik(p_event);
  if jsonb_typeof(p_ubah) is distinct from 'object' then raise exception 'Setelan tidak valid'; end if;
  for k, v in select * from jsonb_each(p_ubah) loop
    if k = 'catat_nominal' and jsonb_typeof(v) = 'boolean' then continue; end if;
    if k = 'bahasa' and v in ('"id"', '"en"', '"id+en"') then continue; end if;
    if k = 'mati' and jsonb_typeof(v) = 'object' and not exists (select 1 from jsonb_each(v) m where m.key not in ('ucapan', 'tv', 'foto', 'tamu', 'hadiah', 'kapsul') or jsonb_typeof(m.value) <> 'boolean') then continue; end if;
    raise exception 'Setelan tidak valid';
  end loop;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config -> 'guestbook', '{}') || p_ubah
      || case when p_ubah ? 'mati' then jsonb_build_object('mati', coalesce(config #> '{guestbook,mati}', '{}') || (p_ubah -> 'mati')) else '{}' end)
    where id = p_event returning config -> 'guestbook' into v_hasil;
  return v_hasil;
end $$;

-- Sakelar dijaga di tabel, jadi berlaku untuk semua pintu masuk (HP tamu, undangan, tablet). Pemilik sendiri tetap boleh mengisi.
create or replace function public.gb__sakelar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from events where id = new.event_id and config #>> array['guestbook', 'mati', tg_argv[0]] = 'true' and owner is distinct from public.uid_masuk()) then
    raise exception 'Fitur ini sedang dimatikan pemilik acara';
  end if;
  return new;
end $$;
drop trigger if exists gb_sakelar on public.wishes;
create trigger gb_sakelar before insert on public.wishes for each row execute function public.gb__sakelar('ucapan');
drop trigger if exists gb_sakelar on public.guestbook_entries;
create trigger gb_sakelar before insert on public.guestbook_entries for each row execute function public.gb__sakelar('foto');
drop trigger if exists gb_sakelar on public.guestbook_checkins;
create trigger gb_sakelar before insert on public.guestbook_checkins for each row execute function public.gb__sakelar('tamu');
drop trigger if exists gb_sakelar on public.guestbook_gifts;
create trigger gb_sakelar before insert on public.guestbook_gifts for each row execute function public.gb__sakelar('hadiah');
drop trigger if exists gb_sakelar on public.time_capsule;
create trigger gb_sakelar before insert on public.time_capsule for each row execute function public.gb__sakelar('kapsul');

revoke all on function public.gb__milik(uuid), public.gb__catatan_tulis(uuid,text,uuid,jsonb), public.gb__sakelar(), public.gb_catatan_ubah(text,uuid,jsonb,jsonb),
  public.gb_catatan_hapus(text,uuid), public.gb_catatan_kembalikan(bigint), public.gb_catatan_daftar(uuid), public.gb_tempel(uuid,jsonb), public.gb_atur(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.gb_catatan_ubah(text,uuid,jsonb,jsonb), public.gb_catatan_hapus(text,uuid), public.gb_catatan_kembalikan(bigint),
  public.gb_catatan_daftar(uuid), public.gb_tempel(uuid,jsonb), public.gb_atur(uuid,jsonb) to authenticated;


-- ===================== Serah Terima (produk/serah-terima/supabase/delivery.sql)
-- Serah Terima Kenangan · Atelier Dua Kenari
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh tabel events).
-- Supabase Dashboard > SQL Editor > tempel > Run. Aman dijalankan ulang.
-- Prinsip: pengantin (anon) tidak menyentuh tabel. Hanya 2 fungsi: delivery_cover (sampul tanpa isi) dan open_delivery (isi, butuh PIN).
-- Skrip laptop pemilik memakai service_role key yang disimpan di laptop pemilik (BUKAN di repo / website).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.events(id) on delete cascade,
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

create or replace function public.deliveries_touch() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if new.ready_at is not null then new.purge_after := new.ready_at + make_interval(days => new.retention_days); end if;
  return new;
end $$;
drop trigger if exists deliveries_touch on public.deliveries;
create trigger deliveries_touch before insert or update on public.deliveries for each row execute function public.deliveries_touch();

-- ---------- Row Level Security ----------
alter table public.deliveries enable row level security;
revoke all on public.deliveries from anon;

drop policy if exists owner_deliveries on public.deliveries;
create policy owner_deliveries on public.deliveries for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

-- Pengingat masa simpan untuk halaman pemilik (RLS tetap berlaku karena security_invoker).
create or replace view public.delivery_reminders with (security_invoker = true) as
  select d.event_id, e.slug, e.config->'names' as names, e.config->>'date' as event_date,
         d.status, d.ready_at, d.purge_after, d.r2_file_count, d.drive_file_count,
         ceil(extract(epoch from (d.purge_after - now())) / 86400)::int as days_left
  from public.deliveries d join public.events e on e.id = d.event_id
  where d.status = 'ready';
revoke all on public.delivery_reminders from anon;

-- ---------- Fungsi untuk pengantin ----------
-- Sampul halaman (nama + tema) supaya layar PIN sudah bertema. Tidak berisi file apa pun.
create or replace function public.delivery_cover(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('label', e.config->>'label', 'names', e.config->'names', 'style', e.style, 'kredit', e.config->'kredit', 'theme', coalesce(e.config->'theme', '{}'::jsonb))
  from deliveries d join events e on e.id = d.event_id
  where d.token = p_token and d.status in ('ready','purged');
$$;

-- Buka isi halaman dengan PIN. 5 kali salah = terkunci 15 menit.
-- Sengaja mengembalikan {error} alih-alih raise, supaya hitungan salah PIN tidak ikut dibatalkan.
create or replace function public.open_delivery(p_token text, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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
create or replace function public.set_delivery_pin(p_event uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_pin !~ '^[0-9]{6}$' then raise exception 'PIN harus 6 angka'; end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and not exists (select 1 from events where id = p_event and owner = public.uid_masuk()) then
    raise exception 'Bukan acara Anda';
  end if;
  update deliveries set pin_hash = crypt(p_pin, gen_salt('bf')), failed_pins = 0, locked_until = null where event_id = p_event;
end $$;

-- ---------- Ulasan, izin dipakai sebagai contoh, dan pilihan foto album cetak (fitur 199-200) ----------
create table if not exists public.delivery_feedback (
  delivery_id uuid primary key references public.deliveries(id) on delete cascade,
  rating int check (rating between 1 and 5),
  body text check (char_length(body) <= 600),
  izin text not null default 'tidak' check (izin in ('boleh','tanpa_wajah','tidak')),
  favorit jsonb not null default '[]'::jsonb check (jsonb_array_length(favorit) <= 300),
  updated_at timestamptz not null default now()
);
alter table public.delivery_feedback enable row level security;
revoke all on public.delivery_feedback from anon;
drop policy if exists owner_feedback on public.delivery_feedback;
create policy owner_feedback on public.delivery_feedback for select to authenticated
  using (exists (select 1 from public.deliveries d join public.events e on e.id = d.event_id where d.id = delivery_id and e.owner = auth.uid()));

-- Kirim ulasan / pilihan foto. PIN dicek dengan hitungan salah yang sama seperti open_delivery.
-- Kolom yang dikirim null tidak menimpa isian sebelumnya.
create or replace function public.kirim_umpan_balik(p_token text, p_pin text, p_rating int, p_body text, p_izin text, p_favorit jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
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

revoke all on function public.kirim_umpan_balik(text,text,int,text,text,jsonb) from public;
grant execute on function public.kirim_umpan_balik(text,text,int,text,text,jsonb) to anon, authenticated;

revoke all on function public.delivery_cover(text), public.open_delivery(text,text), public.set_delivery_pin(uuid,text) from public;
grant execute on function public.delivery_cover(text), public.open_delivery(text,text) to anon, authenticated;
grant execute on function public.set_delivery_pin(uuid,text) to authenticated, service_role;

-- Skrip laptop pemilik (serah_terima.py) memakai kunci secret = peran service_role.
-- Di project Supabase baru, tabel buatan SQL Editor tidak otomatis bisa dibaca service_role.
-- service_role tetap hanya ada di laptop pemilik dan Edge Function, tidak pernah di website.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;


-- ===================== Telepon Pesan Suara (produk/telepon-pesan-suara/supabase/audio.sql)
-- Telepon Pesan Suara · Atelier Dua Kenari
-- Urutan jalan: undangan-digital/supabase/schema.sql → bersama/supabase/perangkat.sql → file ini. Aman dijalankan ulang.
-- Prinsip (KONVENSI.md):
--  * Tablet telepon masuk dengan KODE PERANGKAT bersama (public.event_devices / device_event), bukan akun pemilik.
--  * Offline dulu: tablet membuat sendiri id pesan + token dengar ulang, jadi QR bisa langsung diberikan.
--    Halaman dengar ulang menampilkan "sedang dikirim" sampai filenya terunggah.
--  * Tamu (anon) tidak menyentuh tabel; hanya fungsi di bawah. File ada di R2 lewat Edge Function r2-sign.
--  * Tamu hanya bisa membuka pesannya sendiri (token per pesan). Pengantin membuka semua lewat kunci dengar rahasia.

create extension if not exists pgcrypto;

create table if not exists public.audio_messages (
  id uuid primary key,                  -- dibuat tablet (offline)
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid references public.guests(id) on delete set null,   -- terisi bila tamu memindai QR undangan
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
alter table public.audio_messages drop constraint if exists audio_messages_mime_check;
alter table public.audio_messages add constraint audio_messages_mime_check
  check (mime ~ '^(audio/(webm|mp4|ogg|mpeg)|video/(webm|mp4))(;.*)?$');
create index if not exists audio_messages_event_time on public.audio_messages(event_id, recorded_at);
-- Tingkat Lanjut: beberapa telepon per acara (no. 84) dan kotak terpisah untuk orang tua mempelai (no. 87).
alter table public.audio_messages add column if not exists phone text check (phone is null or char_length(phone) between 1 and 40);
alter table public.audio_messages add column if not exists untuk text not null default 'pengantin' check (untuk in ('pengantin','orangtua'));
-- Tambahan berbayar 'foto-penelepon': kamera depan tablet memotret tamu saat mulai merekam (izin di layar tamu).
alter table public.audio_messages add column if not exists photo_r2_key text unique;
-- Tambahan 'pesan-jauh': tamu yang tidak datang merekam dari undangan digital (jauh/?e=&u=). 'telepon' = tablet di acara.
alter table public.audio_messages add column if not exists sumber text not null default 'telepon' check (sumber in ('telepon','jauh'));

-- Tiket unggah pesan-jauh: r2-sign mencatat setiap file yang ia izinkan untuk satu kode tamu. register_audio_jauh hanya
-- menerima file dari tiket milik kode tamu itu, jadi kode tamu tidak bisa mencatat file orang lain.
create table if not exists public.audio_jauh_tiket (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid not null references public.guests(id) on delete cascade,
  r2_key text not null unique,
  at timestamptz not null default now()
);
create index if not exists audio_jauh_tiket_guest on public.audio_jauh_tiket(guest_id, at);

-- Kunci dengar pengantin (link rahasia "kotak surat suara"). Hanya hash yang disimpan.
create table if not exists public.audio_listen_keys (
  event_id uuid primary key references public.events(id) on delete cascade,
  key_hash text not null unique,
  created_at timestamptz not null default now()
);

-- Jejak aktivitas: kapan pesan dibuat, terkirim, didengar, disembunyikan, dihapus, dan oleh siapa (FITUR-200 no. 20 & 92).
create table if not exists public.audio_log (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  message_id uuid,                      -- tanpa FK: baris log tetap ada setelah pesannya dihapus
  action text not null check (action in ('dibuat','dikirim','didengar_tamu','kotak_dibuka','disembunyikan','ditampilkan','dihapus_tamu','dihapus_pemilik')),
  actor uuid,                           -- akun pemilik; null = tamu / perangkat / pengantin
  at timestamptz not null default now()
);
create index if not exists audio_log_event_time on public.audio_log(event_id, at desc);

-- ---------- Row Level Security ----------
alter table public.audio_messages    enable row level security;
alter table public.audio_listen_keys enable row level security;
alter table public.audio_log         enable row level security;
alter table public.audio_jauh_tiket  enable row level security;
revoke all on public.audio_messages, public.audio_listen_keys, public.audio_log, public.audio_jauh_tiket from anon;
revoke insert, update, delete on public.audio_jauh_tiket from authenticated;  -- hanya ditulis fungsi di bawah

-- Pemilik acara: dengarkan, sembunyikan (status = 'hidden'), atau hapus pesan acaranya sendiri.
drop policy if exists owner_audio_messages on public.audio_messages;
create policy owner_audio_messages on public.audio_messages for all to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()))
  with check (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
drop policy if exists owner_audio_listen_keys on public.audio_listen_keys;
create policy owner_audio_listen_keys on public.audio_listen_keys for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_audio_jauh_tiket on public.audio_jauh_tiket;
create policy owner_audio_jauh_tiket on public.audio_jauh_tiket for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));

drop policy if exists owner_audio_log on public.audio_log;
create policy owner_audio_log on public.audio_log for select to authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.owner = auth.uid()));
revoke insert, update, delete on public.audio_log from authenticated;  -- log hanya ditulis fungsi di bawah
-- Pesan tidak pernah dihapus permanen dari browser (file R2 tidak ikut terhapus): pemilik memberi tanda hapus
-- (status 'hidden' + delete_requested_at); skrip Serah Terima yang membersihkan baris dan filenya.
revoke delete on public.audio_messages from authenticated;

-- ---------- Bantuan internal ----------
create or replace function public.audio__sha(p text) returns text language sql immutable
set search_path = public, extensions as $$ select encode(digest(coalesce(p, ''), 'sha256'), 'hex') $$;

create or replace function public.audio__key_ok(p_slug text, p_key text) returns boolean
language sql immutable set search_path = public as $$
  -- KONVENSI: events/<slug>/<produk>/<tahun-bulan-tanggal>/<id>.<ext> (id dibuat r2-sign, bukan id pesan)
  select p_key ~ ('^events/' || p_slug || '/telepon-pesan-suara/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.(weba|webm|m4a|mp4|ogg|mp3)$')
$$;

create or replace function public.audio__photo_key_ok(p_slug text, p_key text) returns boolean
language sql immutable set search_path = public as $$
  select p_key ~ ('^events/' || p_slug || '/telepon-pesan-suara/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\.jpg$')
$$;

create or replace function public.audio__log_trg() returns trigger
language plpgsql security definer set search_path = public as $$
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
drop trigger if exists audio_messages_log on public.audio_messages;
create trigger audio_messages_log after insert or update or delete on public.audio_messages
  for each row execute function public.audio__log_trg();
-- KEAMANAN: fungsi pemicu tidak perlu bisa dipanggil lewat API (pemicu tetap jalan).
revoke all on function public.audio__log_trg() from public, anon, authenticated;

-- ---------- Tablet telepon ----------
-- Cek kode perangkat saat kru memasang tablet (supaya salah ketik ketahuan sebelum tamu merekam).
create or replace function public.audio_device_ok(p_slug text, p_device_code text)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select device_event(p_slug, p_device_code, 'telepon-pesan-suara') is not null;
$$;

-- Catat pesan. Boleh dipanggil dua kali oleh antrean offline:
--   1) tanpa r2_key  → status 'pending' (QR sudah berlaku, halaman tamu: "sedang dikirim")
--   2) dengan r2_key → status 'ready'
-- Idempoten: mengirim ulang data yang sama tidak membuat baris ganda.
drop function if exists public.register_audio(text,text,uuid,text,text,numeric,text,text,text,timestamptz);  -- versi lama (10 parameter)
create or replace function public.register_audio(
  p_slug text, p_device_code text, p_id uuid, p_token text, p_r2_key text,
  p_duration numeric, p_mime text, p_guest_code text default null, p_guest_name text default null,
  p_recorded_at timestamptz default null, p_phone text default null, p_untuk text default 'pengantin')
returns text language plpgsql security definer set search_path = public, extensions as $$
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
create or replace function public.register_audio_photo(p_slug text, p_device_code text, p_id uuid, p_token text, p_photo_r2_key text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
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
create or replace function public.audio__jauh_ok(p_slug text, p_guest_code text)
returns uuid language sql stable security definer set search_path = public as $$
  select g.id from events e join guests g on g.event_id = e.id
  where e.slug = p_slug and e.status = 'live' and g.code = lower(coalesce(p_guest_code, ''))
    and coalesce(e.config->'paket'->'telepon-pesan-suara'->'tambahan', '[]'::jsonb) ? 'pesan-jauh';
$$;

-- Dipanggil r2-sign (service role) SEBELUM memberi URL unggah. false = tolak (403).
-- Batas: 6 tiket per kode tamu, 3 per 10 menit, 1000 per acara (tiket = izin unggah, termasuk yang batal dipakai).
create or replace function public.audio_jauh_tiket_baru(p_slug text, p_guest_code text, p_r2_key text)
returns boolean language plpgsql security definer set search_path = public as $$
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
create or replace function public.register_audio_jauh(
  p_slug text, p_guest_code text, p_id uuid, p_token text, p_r2_key text, p_duration numeric, p_mime text,
  p_guest_name text default null, p_website text default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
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
create or replace function public.get_my_message(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.delete_my_message(p_token text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update audio_messages set status = 'hidden', delete_requested_at = now()
   where char_length(coalesce(p_token, '')) between 16 and 40 and share_hash = audio__sha(p_token) and status <> 'hidden';
  return found;
end $$;

-- ---------- Pemilik ----------
-- Buat (atau ganti) kunci dengar pengantin. Kunci asli hanya tampil sekali; kunci lama langsung tidak berlaku.
create or replace function public.audio_new_listen_key(p_slug text)
returns text language plpgsql volatile security definer set search_path = public, extensions as $$
declare v_event uuid; v_key text;
begin
  select id into v_event from events where slug = p_slug and owner = public.uid_masuk();
  if v_event is null then raise exception 'Acara tidak ditemukan'; end if;
  v_key := encode(gen_random_bytes(16), 'hex');   -- 32 karakter: muat di batas kode r2-sign (6–40)
  insert into audio_listen_keys(event_id, key_hash) values (v_event, audio__sha(v_key))
  on conflict (event_id) do update set key_hash = excluded.key_hash, created_at = now();
  return v_key;
end $$;

-- ---------- Pengantin: kotak surat suara (link rahasia) ----------
create or replace function public.audio__event_by_key(p_slug text, p_key text)
returns uuid language sql stable security definer set search_path = public as $$
  select e.id from events e join audio_listen_keys k on k.event_id = e.id
  where e.slug = p_slug and char_length(coalesce(p_key, '')) between 6 and 40 and k.key_hash = audio__sha(p_key);
$$;

create or replace function public.audio_inbox(p_slug text, p_key text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.audio_boleh_lihat(p_slug text, p_key text, p_files text[])
returns boolean language sql stable security definer set search_path = public as $$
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
revoke all on function public.audio__sha(text), public.audio__key_ok(text,text), public.audio__photo_key_ok(text,text),
  public.register_audio_photo(text,text,uuid,text,text),
  public.audio__jauh_ok(text,text), public.audio_jauh_tiket_baru(text,text,text),
  public.register_audio_jauh(text,text,uuid,text,text,numeric,text,text,text),
  public.audio__event_by_key(text,text), public.audio_boleh_lihat(text,text,text[]),
  public.audio_new_listen_key(text),
  public.register_audio(text,text,uuid,text,text,numeric,text,text,text,timestamptz,text,text),
  public.get_my_message(text), public.delete_my_message(text), public.audio_inbox(text,text),
  public.audio_device_ok(text,text)
  from public, anon, authenticated;
grant execute on function public.register_audio(text,text,uuid,text,text,numeric,text,text,text,timestamptz,text,text),
  public.register_audio_photo(text,text,uuid,text,text),
  public.register_audio_jauh(text,text,uuid,text,text,numeric,text,text,text),
  public.get_my_message(text), public.delete_my_message(text), public.audio_inbox(text,text),
  public.audio_device_ok(text,text) to anon, authenticated;
grant execute on function public.audio_new_listen_key(text) to authenticated;
grant execute on function public.audio_boleh_lihat(text,text,text[]) to service_role;   -- hanya r2-sign
grant execute on function public.audio_jauh_tiket_baru(text,text,text) to service_role; -- hanya r2-sign (jalur PUT kode tamu)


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


-- ===================== Lagu Acara: ganti sampul/file + sakelar link tamu (produk/vinyl-player/supabase/ganti-lagu.sql)
-- Lagu Acara: ganti sampul/file lagu + kembalikan yang lama, dan sakelar "Link tamu dibuka" yang dijaga di database.
-- Disetujui pemilik 29 Des 2026. Jalankan sesudah vinyl.sql. Aman diulang. Membatalkan: BATAL-ganti-lagu.sql.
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
             or (t.event_id = (select id from tam) and t.guest_visible and vinyl__publik(t.rights_class) and vinyl__fase(e.config) <> 'ended' and not coalesce((e.config #>> '{vinyl,tamu_tutup}')::boolean, false))))
  select ((select id from dev) is not null or (select id from tam) is not null)
     and coalesce(cardinality(p_files), 0) between 1 and 200
     and not exists (select 1 from unnest(p_files) f where f not in (select k from boleh));
$$;


-- ===================== Acara CONTOH untuk uji coba (boleh dihapus kapan saja)
insert into public.events(slug, style, config, status, owner) values ('contoh-dermaga-senja', 'dermaga-senja', '{"is_sample": true, "label": "Pernikahan", "names": ["Tenri", "Fadli"], "parents": "Putri dari Bapak Andi Baso Mappe & Ibu Hj. Nurhayati\nPutra dari Bapak Syarifuddin & Ibu Rosdiana", "date": "2027-09-18T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-18T08:00:00+08:00", "end": "2027-09-18T09:30:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-18T10:00:00+08:00", "end": "2027-09-18T13:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#2B1B45", "fg": "#FBEBD6", "accent": "#F3C67E", "card": "#3A2456", "font_display": "Marcellus", "font_body": "Alegreya Sans", "motif": "dermaga-senja", "bingkai": "tengah", "warna": [{"id": "", "nama": "Emas Lampu", "accent": "#F3C67E"}, {"id": "mawar", "nama": "Merah Jambu", "accent": "#F6BFC0"}, {"id": "gading", "nama": "Gading", "accent": "#F6E7CB"}, {"id": "jingga", "nama": "Jingga Senja", "accent": "#FFB27A"}, {"id": "lembayung", "nama": "Lembayung", "accent": "#D9C3F2"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Andi Tenri Ayu", "parents": "Putri pertama Bapak Andi Baso Mappe & Ibu Hj. Nurhayati", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.tenri"}, {"full_name": "Fadli Rahman", "parents": "Putra kedua Bapak Syarifuddin & Ibu Rosdiana", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.fadli"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Menunggu kapal", "text": "Kapal ke Parepare telat empat jam. Kami duduk bersebelahan dan berbagi roti sampai kapalnya datang.", "photo": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Pindah kota", "text": "Fadli bekerja di Balikpapan. Setiap Jumat sore, ia pulang ke Samarinda.", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "60% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Fadli datang membawa dua belas bosara. Yang paling cepat habis barongko buatan ibunya.", "photo": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Andi Tenri Ayu", "number": "0000 3333 4444"}], "gift_address": {"name": "Andi Tenri Ayu", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Marun, ungu tua, atau krem.", "colors": ["#6E1F33", "#3A2456", "#C98F4E", "#FBEBD6"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Andi Baso Mappe", "Keluarga Besar Bapak Syarifuddin"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from public.events where slug = 'contoh-dermaga-senja' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from public.events where slug = 'contoh-dermaga-senja' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-gebyok-asri', 'gebyok-asri', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di lapangan sebelah pendopo."}], "theme": {"bg": "#F4EDE0", "fg": "#3A2A20", "accent": "#5A1414", "card": "#FBF6EC", "font_display": "Cormorant SC", "font_body": "EB Garamond", "motif": "gebyok-asri", "warna": [{"id": "", "nama": "Marun", "accent": "#5A1414"}, {"id": "jati", "nama": "Cokelat Jati", "accent": "#4A2C17"}, {"id": "lumut", "nama": "Hijau Lumut", "accent": "#2F4430"}, {"id": "wedelan", "nama": "Biru Wedelan", "accent": "#24405A"}, {"id": "manggis", "nama": "Ungu Manggis", "accent": "#4B2140"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari.", "photo": {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: bertemu", "pos": "50% 30%"}}, {"date": "2022", "title": "Saling mengenal", "text": "Sering latihan bareng, lalu Wisnu mulai rutin mengantar Sekar pulang setelah latihan.", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: saling mengenal", "pos": "50% 35%"}}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah.", "photo": {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: lamaran", "pos": "50% 30%"}}, {"date": "2027", "title": "Menikah", "text": "Ijab kabul di Masjid Al-Ikhlas, lalu panggih di pendopo bersama keluarga dan sahabat.", "photo": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: menikah", "pos": "50% 30%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.30", "title": "Tamu akad tiba"}, {"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Upacara panggih"}, {"time": "11.30", "title": "Resepsi dan ramah tamah"}, {"time": "13.30", "title": "Foto bersama keluarga"}], "dress_code": {"text": "Batik atau kebaya, nuansa cokelat sogan dan krem.", "colors": ["#4A2C17", "#845E1C", "#C99A45", "#EBDDBE", "#F4EBD6"]}, "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "turut": ["Keluarga Besar Bapak Hadi Santoso", "Keluarga Besar Bapak Suryo Pranoto", "Keluarga Besar Eyang Sastro Wiryo"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from public.events where slug = 'contoh-gebyok-asri' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-jawa-lengkung', 'jawa', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda"}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F4EBD6", "fg": "#3A2412", "accent": "#845E1C", "card": "#EBDDBE", "font_display": "Cormorant Garamond", "font_body": "Lora", "motif": "jawa", "bingkai": "M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}, "closing": {"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari."}, {"date": "2022", "title": "Saling mengenal", "text": "Dua tahun berjalan pelan: latihan bersama, pulang bersama, dan banyak cerita."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Kami melangkah ke ijab kabul dan panggih, dengan doa restu dari Anda."}], "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "sampul": "lengkung", "huruf": "script", "city": "Samarinda", "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from public.events where slug = 'contoh-jawa-lengkung' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-jawa-tanpa-foto', 'jawa', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda"}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#F4EBD6", "fg": "#3A2412", "accent": "#845E1C", "card": "#EBDDBE", "font_display": "Cormorant Garamond", "font_body": "Lora", "motif": "jawa", "bingkai": "M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z"}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "instagram": "contoh.wisnu"}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari."}, {"date": "2022", "title": "Saling mengenal", "text": "Dua tahun berjalan pelan: latihan bersama, pulang bersama, dan banyak cerita."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Kami melangkah ke ijab kabul dan panggih, dengan doa restu dari Anda."}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "tanpa_foto": true, "city": "Samarinda", "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from public.events where slug = 'contoh-jawa-tanpa-foto' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-jawa', 'jawa', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Sekar", "Wisnu"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "start": "2027-06-06T09:00:00+08:00", "end": "2027-06-06T10:00:00+08:00", "place": "Masjid Al-Ikhlas, Sempaja, Samarinda", "maps_query": "Samarinda", "notes": "Parkir tersedia di halaman masjid."}, {"title": "Panggih & Resepsi", "start": "2027-06-06T11:00:00+08:00", "end": "2027-06-06T14:00:00+08:00", "place": "Pendopo Ndalem Sekar, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di lapangan sebelah pendopo."}], "theme": {"bg": "#F4EBD6", "fg": "#3A2412", "accent": "#845E1C", "card": "#EBDDBE", "font_display": "Vidaloka", "font_body": "Poppins", "motif": "jawa", "bingkai": "M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1650377509454-1bbd8392e122?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berbusana adat", "w": 1080, "h": 1620, "pos": "50% 30%"}, "hero": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri berdampingan", "w": 1080, "h": 1620, "pos": "50% 35%"}, "countdown": {"src": "https://images.unsplash.com/photo-1541700513212-79f419c0221d?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "venue": {"src": "https://images.unsplash.com/photo-1610425303802-f09737e52e28?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pendopo joglo dengan kursi tamu di taman", "w": 1080, "h": 1440}}, "couple": [{"full_name": "Sekar Ayuningtyas", "parents": "Putri kedua Bapak Hadi Santoso & Ibu Ratna Wulandari", "photo": {"src": "https://images.unsplash.com/photo-1650377509428-11e7fe8614a9?w=1080&h=1440&q=70&auto=format&fit=crop", "alt": "Foto contoh: potret pengantin wanita", "w": 1080, "h": 1440, "pos": "50% 20%"}, "instagram": "contoh.sekar"}, {"full_name": "Wisnu Aji Pradana", "parents": "Putra pertama Bapak Suryo Pranoto & Ibu Endah Lestari", "photo": {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?rect=560,1760,1560,2080&w=1080&q=70&auto=format", "alt": "Foto contoh: potret pengantin pria", "w": 1080, "h": 1440}, "instagram": "contoh.wisnu"}], "gallery": [{"src": "https://images.unsplash.com/photo-1650472185090-a8cfdd9a38d3?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan duduk berdua", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1551843326-629cf58c42a5?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita berbusana emas", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073220743-ee78b02eb029?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: tangan pengantin berhias henna", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1650377509488-724221735c19?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan pengantin berdiri", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1673073206031-5294044a9433?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pengantin wanita tersenyum", "w": 1080, "h": 1620}], "story": [{"date": "2021", "title": "Bertemu", "text": "Kami berkenalan di sanggar tari Sekar Pandan. Wisnu menabuh gamelan, Sekar menari."}, {"date": "2022", "title": "Saling mengenal", "text": "Sering latihan bareng, lalu Wisnu mulai rutin mengantar Sekar pulang setelah latihan."}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Wisnu datang nontoni dan melamar dengan sederhana di rumah."}, {"date": "2027", "title": "Menikah", "text": "Ijab kabul di Masjid Al-Ikhlas, lalu panggih di pendopo bersama keluarga dan sahabat."}], "gift": [{"bank": "Bank Contoh", "holder": "Sekar Ayuningtyas", "number": "0000 1111 2222"}], "gift_address": {"name": "Sekar Ayuningtyas", "phone": "0812-0000-0000", "address": "Jl. Contoh Melati No. 7, Sempaja, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "huruf": "script", "rundown": [{"time": "08.30", "title": "Tamu akad tiba"}, {"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Upacara panggih"}, {"time": "11.30", "title": "Resepsi dan ramah tamah"}, {"time": "13.30", "title": "Foto bersama keluarga"}], "dress_code": {"text": "Batik atau kebaya, nuansa cokelat sogan dan krem.", "colors": ["#4A2C17", "#845E1C", "#C99A45", "#EBDDBE", "#F4EBD6"]}, "livestream": {"url": "https://www.youtube.com/live/aqz-KE-bpKQ", "note": "Bagi keluarga dan sahabat yang berhalangan hadir, tonton langsung di sini."}, "videos": [{"youtube": "aqz-KE-bpKQ", "title": "Contoh video (nanti diganti video pengantin)"}], "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "rsvp_tanya": [{"id": "menu", "label": "Pilihan menu", "tipe": "pilihan", "pilihan": ["Biasa", "Vegetarian"], "wajib": false}], "turut": ["Keluarga Besar Bapak Hadi Santoso", "Keluarga Besar Bapak Suryo Pranoto", "Keluarga Besar Eyang Sastro Wiryo"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Bapak Rudi & Keluarga', null, null from public.events where slug = 'contoh-jawa' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-kampung-pesta', 'kampung-pesta', '{"is_sample": true, "label": "Pernikahan", "names": ["Nadira", "Rizky"], "parents": "Putri dari Bapak Hendra & Ibu Lestari\nPutra dari Bapak Surya & Ibu Wulan", "date": "2027-09-18T11:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-18T08:00:00+08:00", "end": "2027-09-18T09:30:00+08:00", "place": "Rumah mempelai wanita, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-18T11:00:00+08:00", "end": "2027-09-18T14:00:00+08:00", "place": "Gedung Contoh, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#FFF3DF", "fg": "#4A2130", "accent": "#B8304F", "card": "#FFFDF8", "font_display": "Marcellus", "font_body": "Nunito", "motif": "kampung-pesta"}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Nadira Azzahra", "parents": "Putri pertama Bapak Hendra & Ibu Lestari", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.nadira"}, {"full_name": "Rizky Pratama", "parents": "Putra kedua Bapak Surya & Ibu Wulan", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.rizky"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2023", "title": "Foto berdua pertama", "text": "Antre bilik foto di pasar malam. Hasilnya buram, tapi masih kami simpan sampai sekarang.", "photo": {"src": "../themes/kampung-pesta/a/dekat-foto.webp", "alt": "Bilik foto di kampung", "w": 1080, "h": 760}}, {"date": "2026", "title": "Lamaran di bawah pohon", "text": "Rizky menggantung satu kertas di pohon belakang rumah. Nadira membacanya, lalu mengangguk.", "photo": {"src": "../themes/kampung-pesta/a/dekat-pohon.webp", "alt": "Pohon ucapan yang berbunga", "w": 1080, "h": 760}}, {"date": "2027", "title": "Hari ini", "text": "Sekampung ikut ramai, dan kalian sudah sampai di sini.", "photo": {"src": "../themes/kampung-pesta/a/dekat-pelaminan.webp", "alt": "Pelaminan di kampung pesta", "w": 1080, "h": 760}}], "gift": [{"bank": "Bank Contoh", "holder": "Nadira Azzahra", "number": "0000 1234 5678"}], "gift_address": {"name": "Nadira Azzahra", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "11.00", "title": "Resepsi dibuka"}, {"time": "13.00", "title": "Lempar buket"}], "dress_code": {"text": "Merah marun, krem, atau biru malam.", "colors": ["#7A1F36", "#FFF3DF", "#E9B35E", "#1B2F5E"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Hendra", "Keluarga Besar Bapak Surya"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from public.events where slug = 'contoh-kampung-pesta' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from public.events where slug = 'contoh-kampung-pesta' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-kereta-malam', 'kereta-malam', '{"is_sample": true, "label": "Pernikahan", "names": ["Nadine", "Aksa"], "parents": "Putri dari Bapak Hartono & Ibu Mirna\nPutra dari Bapak Iskandar & Ibu Yulia", "date": "2027-06-12T18:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-06-12T16:00:00+08:00", "end": "2027-06-12T17:00:00+08:00", "place": "Rumah keluarga Bapak Hartono, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 15.30."}, {"title": "Resepsi Malam", "start": "2027-06-12T18:30:00+08:00", "end": "2027-06-12T21:30:00+08:00", "place": "Gedung Contoh, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#FCEEE7", "fg": "#1B2547", "accent": "#22356F", "card": "#FFFAF3", "font_display": "Federo", "font_body": "Cabin", "motif": "kereta-malam", "bingkai": "jendela", "warna": [{"id": "", "nama": "Biru Malam", "accent": "#22356F"}, {"id": "marun", "nama": "Marun Beludru", "accent": "#7E2642"}, {"id": "hijau", "nama": "Hijau Gerbong", "accent": "#1F5247"}, {"id": "ungu", "nama": "Ungu Senja", "accent": "#5A2F6E"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Nadine Hartono", "parents": "Putri pertama Bapak Hartono & Ibu Mirna", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.nadine"}, {"full_name": "Aksa Iskandar", "parents": "Putra kedua Bapak Iskandar & Ibu Yulia", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.aksa"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Kursi yang tertukar", "text": "Aksa duduk di kursi Nadine di kereta malam ke Solo. Nadine membiarkannya, asal boleh menumpang isi daya ponsel.", "photo": {"src": "../themes/kereta-malam/a/cerita-1.webp", "alt": "Lukisan Solo tahun 1869", "w": 900, "h": 600}}, {"date": "2025", "title": "Fajar di Bromo", "text": "Dinginnya sampai cincin hampir jatuh ke pasir. Nadine bilang iya sebelum Aksa selesai bertanya.", "photo": {"src": "../themes/kereta-malam/a/cerita-2.webp", "alt": "Lukisan gunung Bromo tahun 1869", "w": 900, "h": 600}}, {"date": "2027", "title": "Berangkat berdua", "text": "Kali ini kursinya bersebelahan, dan kalian ikut di gerbong yang sama.", "photo": {"src": "../themes/kereta-malam/a/cerita-3.webp", "alt": "Lukisan pantai Anyer tahun 1869", "w": 900, "h": 600}}], "gift": [{"bank": "Bank Contoh", "holder": "Nadine Hartono", "number": "0000 5555 6666"}], "gift_address": {"name": "Nadine Hartono", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "16.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "17.00", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "18.30", "title": "Resepsi dibuka"}, {"time": "20.30", "title": "Lempar buket"}], "dress_code": {"text": "Biru malam, merah muda, marun, atau krem.", "colors": ["#22356F", "#E294A0", "#7E2642", "#FFF3E2"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Hartono", "Keluarga Besar Bapak Iskandar"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from public.events where slug = 'contoh-kereta-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from public.events where slug = 'contoh-kereta-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-minimal', 'minimal', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Nadia", "Fajar"], "date": "2027-09-11T18:30:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "schedule": [{"title": "Pemberkatan & Resepsi", "start": "2027-09-11T18:30:00+08:00", "end": "2027-09-11T21:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di basement gedung, pintu masuk dari jalan samping."}, {"title": "Jamuan Keluarga & VIP", "start": "2027-09-11T17:00:00+08:00", "end": "2027-09-11T18:00:00+08:00", "place": "Ruang Anggrek, Samarinda", "maps_query": "Samarinda", "groups": ["vip"]}], "gift": [{"bank": "Bank Contoh", "holder": "Nadia Putri", "number": "0000 1111 2222"}], "theme": {"bg": "#FAFAF7", "fg": "#141414", "accent": "#9C3D2E", "card": "#F0EFEA", "font_display": "Bodoni Moda", "font_body": "Jost", "motif": "minimal"}, "story": [{"date": "2019", "title": "Satu kantor, beda lantai", "text": "Bertemu di lift setiap pagi selama setahun sebelum akhirnya menyapa."}, {"date": "2025", "title": "Lamaran", "text": "Disaksikan dua keluarga di rumah Nadia."}], "gallery": [{"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan", "w": 1080, "h": 1620}, {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan", "w": 1080, "h": 1764}], "dress_code": {"text": "Nuansa netral: hitam, putih, atau krem.", "colors": ["#141414", "#FAFAF7", "#D8CBB3"]}, "rules": ["Acara khusus dewasa.", "Mohon tidak mengirim karangan bunga papan."], "livestream": {"url": "https://www.youtube.com/", "label": "Tonton siaran langsung", "note": "Bagi yang berhalangan hadir."}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berjalan bergandengan tangan", "w": 1080, "h": 1620, "pos": "50% 60%"}, "hero": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdekatan, tersenyum", "w": 1080, "h": 1764, "pos": "50% 30%"}, "countdown": {"src": "https://images.unsplash.com/photo-1670014235502-08593dc092b4?w=1080&q=70&auto=format&fit=crop", "alt": ""}, "closing": {"src": "https://images.unsplash.com/photo-1670013784435-5c9ade925c31?w=1080&q=70&auto=format&fit=crop", "alt": ""}}, "couple": [{"full_name": "Nadia", "parents": ""}, {"full_name": "Fajar", "parents": ""}], "sampul": "atas", "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Kak Mega', null, null from public.events where slug = 'contoh-minimal' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'v1p9', 'Bapak Direktur & Ibu', 'vip', 2 from public.events where slug = 'contoh-minimal' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-pixel', 'pixel', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Laras", "Bima"], "parents": "Putri dari Bapak Hadi Santoso & Ibu Ratna Wulandari\nPutra dari Bapak Suryo Pranoto & Ibu Endah Lestari", "date": "2027-02-14T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Player 2 telah bergabung. Petualangan baru dimulai.", "source": "Laras & Bima"}, "schedule": [{"title": "Akad Nikah", "start": "2027-02-14T10:00:00+08:00", "end": "2027-02-14T11:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}, {"title": "Resepsi", "start": "2027-02-14T19:00:00+08:00", "end": "2027-02-14T21:30:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda"}], "theme": {"bg": "#1E2246", "fg": "#F7F1E3", "accent": "#FFC857", "card": "#2B3063", "font_display": "Pixelify Sans", "font_body": "Pixelify Sans", "motif": "pixel"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["film-suara", "foto-penelepon", "pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Sari & Keluarga', null, null from public.events where slug = 'contoh-pixel' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'p4m9', 'Dimas', null, null from public.events where slug = 'contoh-pixel' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-rumah-kenari', 'rumah-kenari', '{"is_sample": true, "label": "Undangan Pernikahan", "names": ["Alya", "Rendra"], "parents": "Putri dari Bapak Irwan Hidayat & Ibu Lestari Ningsih\nPutra dari Bapak Agus Firmansyah & Ibu Dewi Kartika", "date": "2027-09-19T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kekuasaan-Nya ialah Dia menciptakan untukmu pasangan hidup dari jenismu sendiri, supaya kamu merasa tenteram kepadanya.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-19T08:00:00+08:00", "end": "2027-09-19T09:30:00+08:00", "place": "Aula Kenari, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-19T10:00:00+08:00", "end": "2027-09-19T13:00:00+08:00", "place": "Taman Kenari, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#F5EDDC", "fg": "#2F3128", "accent": "#2C4433", "card": "#FCF7EC", "font_display": "Marcellus", "font_body": "Lora", "motif": "rumah-kenari", "bingkai": "lengkung", "warna": [{"id": "", "nama": "Hijau Botol", "accent": "#2C4433"}, {"id": "biru", "nama": "Biru Senja", "accent": "#2A4358"}, {"id": "bata", "nama": "Merah Bata", "accent": "#74361F"}, {"id": "anggur", "nama": "Merah Anggur", "accent": "#5C2236"}, {"id": "kayu", "nama": "Cokelat Kayu", "accent": "#54391F"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Alya Rahmadani", "parents": "Putri pertama Bapak Irwan Hidayat & Ibu Lestari Ningsih", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.alya"}, {"full_name": "Rendra Firmansyah", "parents": "Putra kedua Bapak Agus Firmansyah & Ibu Dewi Kartika", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.rendra"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Satu meja", "text": "Kami duduk semeja di pernikahan teman, lalu mengobrol sampai kursi mulai dibereskan.", "photo": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Pindah kota", "text": "Rendra bekerja di Balikpapan. Setiap Jumat sore, ia pulang ke Samarinda.", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "60% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Dua keluarga makan malam bersama di rumah Alya. Cincinnya sempat tertinggal di mobil.", "photo": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Alya Rahmadani", "number": "0000 3333 4444"}], "gift_address": {"name": "Alya Rahmadani", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Hijau zaitun, krem, atau cokelat muda.", "colors": ["#36472F", "#7C8462", "#CDBB93", "#EFE3CB"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Irwan Hidayat", "Keluarga Besar Bapak Agus Firmansyah"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from public.events where slug = 'contoh-rumah-kenari' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from public.events where slug = 'contoh-rumah-kenari' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-rumah-peranakan', 'rumah-peranakan', '{"is_sample": true, "label": "Pernikahan", "names": ["Laras", "Bima"], "parents": "Putri dari Bapak Hendra Wijaya & Ibu Lanny\nPutra dari Bapak Surya Gunawan & Ibu Meilan", "date": "2027-02-14T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Seia sekata dalam suka dan duka, rukun sampai rambut memutih bersama.", "source": "Doa kedua keluarga"}, "schedule": [{"title": "Upacara Minum Teh", "groups": ["keluarga"], "start": "2027-02-14T08:00:00+08:00", "end": "2027-02-14T09:30:00+08:00", "place": "Rumah keluarga Bapak Hendra Wijaya, Samarinda", "maps_query": "Samarinda", "notes": "Untuk keluarga kedua mempelai."}, {"title": "Resepsi", "start": "2027-02-14T10:00:00+08:00", "end": "2027-02-14T13:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#FBF1DC", "fg": "#4A1420", "accent": "#8E1224", "card": "#FFF9EC", "font_display": "Marcellus", "font_body": "Alegreya Sans", "motif": "rumah-peranakan", "bingkai": "tengah", "warna": [{"id": "", "nama": "Merah Lak", "accent": "#8E1224"}, {"id": "giok", "nama": "Hijau Giok", "accent": "#14625A"}, {"id": "peony", "nama": "Merah Peony", "accent": "#A82450"}, {"id": "biru", "nama": "Biru Porselen", "accent": "#23508C"}, {"id": "kayu", "nama": "Kayu Tua", "accent": "#6B3A1C"}]}, "photos": {"cover": {"src": "../events/foto-contoh/peranakan-berdua.jpg", "alt": "Foto contoh: pasangan pengantin duduk berdua", "w": 1080, "h": 1440, "pos": "50% 30%"}, "hero": {"src": "../events/foto-contoh/peranakan-berdua.jpg", "alt": "Foto contoh: pasangan pengantin duduk berdua", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Laras Wijaya", "parents": "Putri pertama Bapak Hendra Wijaya & Ibu Lanny", "photo": {"src": "../events/foto-contoh/peranakan-wanita.jpg", "alt": "Foto contoh: potret pengantin wanita", "w": 900, "h": 1200, "pos": "50% 30%"}, "instagram": "contoh.laras"}, {"full_name": "Bima Gunawan", "parents": "Putra kedua Bapak Surya Gunawan & Ibu Meilan", "photo": {"src": "../events/foto-contoh/peranakan-pria.jpg", "alt": "Foto contoh: potret pengantin pria", "w": 900, "h": 1200, "pos": "50% 30%"}, "instagram": "contoh.bima"}], "gallery": [{"src": "../events/foto-contoh/peranakan-berdua.jpg", "alt": "Foto contoh: pasangan pengantin duduk berdua", "w": 1080, "h": 1440, "pos": "50% 14%"}, {"src": "../events/foto-contoh/peranakan-angpao.jpg", "alt": "Foto contoh: pengantin wanita menebar angpao", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "../events/foto-contoh/peranakan-sepatu.jpg", "alt": "Foto contoh: pengantin pria memasangkan sepatu merah", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "../events/foto-contoh/peranakan-teman.jpg", "alt": "Foto contoh: pengantin pria dan dua temannya memegang angpao", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2021", "title": "Salah meja", "text": "Bima duduk di meja yang salah di pesta sepupunya. Laras yang menunjukkan kursinya, lalu mereka mengobrol sampai lampu gedung dimatikan.", "photo": {"src": "../events/foto-contoh/peranakan-teman.jpg", "alt": "Foto contoh: pengantin pria dan dua temannya memegang angpao", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Belajar kue lapis", "text": "Bima belajar membuat kue lapis dari nenek Laras. Tiga loyang pertama gosong, yang keempat habis sore itu juga.", "photo": {"src": "../events/foto-contoh/peranakan-kartu.jpg", "alt": "Foto contoh: pasangan memegang kartu merah", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Keluarga Bima datang membawa dua belas baki. Laras menjawab iya sebelum pertanyaannya selesai.", "photo": {"src": "../events/foto-contoh/peranakan-sepatu.jpg", "alt": "Foto contoh: pengantin pria memasangkan sepatu merah", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Laras Wijaya", "number": "0000 3333 4444"}], "gift_address": {"name": "Laras Wijaya", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Upacara minum teh", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Merah, merah muda, hijau giok, atau krem.", "colors": ["#8E1224", "#E79AA8", "#175850", "#F4E6C9"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Hendra Wijaya", "Keluarga Besar Bapak Surya Gunawan"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from public.events where slug = 'contoh-rumah-peranakan' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from public.events where slug = 'contoh-rumah-peranakan' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.events(slug, style, config, status, owner) values ('contoh-serambi-malam', 'serambi-malam', '{"is_sample": true, "label": "Walimatul ''Ursy", "names": ["Aisyah", "Fahri"], "parents": "Putri dari Bapak Irwan Hidayat & Ibu Lestari Ningsih\nPutra dari Bapak Agus Firmansyah & Ibu Dewi Kartika", "date": "2027-09-19T10:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "quote": {"text": "Dan di antara tanda-tanda kebesaran-Nya ialah Dia menciptakan pasangan-pasangan untukmu dari jenismu sendiri, agar kamu merasa tenteram kepadanya, dan Dia menjadikan di antaramu rasa kasih dan sayang.", "source": "QS. Ar-Rum: 21"}, "schedule": [{"title": "Akad Nikah", "groups": ["keluarga"], "start": "2027-09-19T08:00:00+08:00", "end": "2027-09-19T09:30:00+08:00", "place": "Masjid Al-Ikhlas, Samarinda", "maps_query": "Samarinda", "notes": "Pintu dibuka pukul 07.30."}, {"title": "Resepsi", "start": "2027-09-19T10:00:00+08:00", "end": "2027-09-19T13:00:00+08:00", "place": "Balai Pertemuan Melati, Samarinda", "maps_query": "Samarinda", "notes": "Parkir di halaman depan."}], "theme": {"bg": "#0E2F38", "fg": "#F4EAD2", "accent": "#EBCB8B", "card": "#143E47", "font_display": "EB Garamond", "font_body": "Alegreya Sans", "motif": "serambi-malam", "bingkai": "data:image/webp;base64,UklGRkQEAABXRUJQVlA4IDgEAAAwFACdASo8AGsAPt1oq1CopiOiqTQJmRAbiUAYR4as/Fc/LW0x7SAi1atcg0uZaAvpB6Dfwy81QpdhZeAJbYB9K9Ad7f0Qh+sW3ZF3fe8d8d8KwurMBah2ebIGm+H4QLIrrmU7zQ3d5GXYuhem056VT826bIVyURrflnm1DrdEZrgvP/qHzIhx94jSNTk5ubl6C5gPfz6R6t8Jy6lff1aEYPQAUlR3r6oKhAD+2tBm/1gJOk4ja7OdfYgmJOCo8p17BaEViKoTIpf1e77gA1VKeq3Hl86PJ5lefhYjT8/iWil/cu01GO5MS+n4DwP06P9VUUykudepQ5HtIIgEqp/DQeysfgZIsacXnJRLYydiQ0vSuvz3fEDQ1Xd/Shk9z50kRb6Vj2nYD9ziKuR9OQbXLLirtgY7+K8EFK1NoHtoeJZhn8z13KkSdBtcjFKyTqMMJfIA5uJUruuPs2B/JXS8PojLKWBS46qcjFQGiSXpBIeECwJBSs80Q8H0diYmuexxxpM9GYFmhHRzy/bmypFPC8lR0hdargnexW+/DIbFmTbsIGpm1vJEhM8jQbFkZxA4TxspYOjBWaTto9bTLk6rUoxdvspgZfm28yHiEsoeWgOkt5i3pVhBS1mFDIjwbip7Cu7QnTxBGqfrbOq3djqSuNTqsIn+IOEB4hchiGAYXwoF0TTsuLbZN7ysNW4yZGEPVyQ2jGFeuhxDkWLCJYX+quVNDFJQbKykGvXNtX0/HS5yOfL0iZQKoRXinq8UnmNJQ9PQ/NHCZ4QaVnuKIqtFFj1goRZF8z7Vnm8xA7Uw4OfQTEvYDl3xknAlhA0ZenvY1EmBUneQXvuOgYL/2SYxU4Ae4BF3geT4yi1zhJjd1SvkLUft08s6Cv9Op6Oz5rV80+i3Oh6KgiGYEaGcigCIEforSSZmy6IlpWleBYqZtSas1lj/2Ivn9W5RyHnzrFtVAFqggfHn1MNdamCC3+gBHLFdcEqPVyYzteUcIsHlFXQ4uJH+5mZGalu/w9EhE9WYnsnKl8o+DWva8LgfFrEKG1A7KNjCi/agU3DSOIHLzlQI/PikYi/oi5Dfmtr4qty0+4+t3vQvuGulTk1ZHWTxcVMKCQbYZbObadDVBFQNfcfAg8AJbb8Jkazu4kodWQ3nmIAXvA37Hahkog0gXzcJEno9iPgfDZZESx6Xii/lXx2zBIr75mgt95hzmoHY+DuUb7D5l5BRTS7TZiBbutkiIGq/h/7VZaRdDm94AZuo1CIT9aWgChj4KiSW0L7yeAEuvCIn/ygl1DEcRDcXfFk+UmMexlPcVaQp4J7pKHp8zeuyS66YaKypcwhE1sbcU1l1MkfaibXv9ZbQPzGvRO+17QG0hvGtccju9CC2ib5rBrg5uqK0u/CiXVHNo/1AmMZdxcMNsvQrYNdjd+Eg0oq1CNWVYn+AAAA=", "warna": [{"id": "", "nama": "Emas", "accent": "#EBCB8B"}, {"id": "perak", "nama": "Perak Bulan", "accent": "#DCE3DE"}, {"id": "mawar", "nama": "Emas Mawar", "accent": "#EDBFA6"}, {"id": "gading", "nama": "Gading", "accent": "#F3E6C8"}, {"id": "zaitun", "nama": "Hijau Zaitun", "accent": "#CBD8A6"}]}, "photos": {"cover": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "40% 40%"}, "hero": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 30%"}}, "couple": [{"full_name": "Aisyah Nabila", "parents": "Putri pertama Bapak Irwan Hidayat & Ibu Lestari Ningsih", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.62&fp-y=0.36&fp-z=1.9&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin wanita"}, "instagram": "contoh.aisyah"}, {"full_name": "Fahri Ramadhan", "parents": "Putra kedua Bapak Agus Firmansyah & Ibu Dewi Kartika", "photo": {"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=900&h=1200&fit=crop&crop=focalpoint&fp-x=0.74&fp-y=0.32&fp-z=2&q=70&auto=format", "w": 900, "h": 1200, "alt": "Foto contoh: potret pengantin pria"}, "instagram": "contoh.fahri"}], "gallery": [{"src": "https://images.unsplash.com/photo-1779144976308-7b71cf8be3a9?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan saling bersandar", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}, {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}], "story": [{"date": "2022", "title": "Satu meja", "text": "Kami duduk semeja di pernikahan teman, lalu mengobrol sampai kursi mulai dibereskan.", "photo": {"src": "https://images.unsplash.com/photo-1779144962387-9670037ff44a?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan berdampingan", "w": 1080, "h": 1440, "pos": "50% 40%"}}, {"date": "2024", "title": "Pindah kota", "text": "Fahri bekerja di Balikpapan. Setiap Jumat sore, ia pulang ke Samarinda.", "photo": {"src": "https://images.unsplash.com/photo-1779021713653-013f45488c9e?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di lorong bertiang", "w": 1080, "h": 1440, "pos": "60% 40%"}}, {"date": "2026", "title": "Lamaran", "text": "Dua keluarga makan malam bersama di rumah Aisyah. Cincinnya sempat tertinggal di mobil.", "photo": {"src": "https://images.unsplash.com/photo-1779144999758-4062528dd799?w=1080&q=70&auto=format&fit=crop", "alt": "Foto contoh: pasangan di tepi balkon", "w": 1080, "h": 1440, "pos": "50% 40%"}}], "gift": [{"bank": "Bank Contoh", "holder": "Aisyah Nabila", "number": "0000 3333 4444"}], "gift_address": {"name": "Aisyah Nabila", "phone": "0812-0000-0000", "address": "Jl. Contoh Kenari No. 12, Samarinda 75119"}, "qris": {"src": "../events/foto-contoh/qris-contoh.svg", "alt": "Contoh kode QRIS (bukan kode pembayaran asli)"}, "paket": {"undangan-digital": {"pilihan": "personal"}, "telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["pesan-jauh"]}, "ipadbooth-acara": {"pilihan": "keliling-stand", "jam": 3, "tambahan": ["video", "cetak"]}, "qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "serah-terima": {"pilihan": "standar"}}, "city": "Samarinda", "rundown": [{"time": "08.00", "title": "Akad nikah", "groups": ["keluarga"]}, {"time": "09.30", "title": "Foto keluarga", "groups": ["keluarga"]}, {"time": "10.00", "title": "Resepsi dibuka"}, {"time": "11.30", "title": "Lempar buket"}], "dress_code": {"text": "Hijau tua, krem, atau emas pucat.", "colors": ["#1D4A52", "#8FA89A", "#E3CD9E", "#F4EAD2"]}, "rules": ["Mohon hadir 15 menit sebelum acara dimulai.", "Tunjukkan kode QR undangan di meja penerima tamu."], "turut": ["Keluarga Besar Bapak Irwan Hidayat", "Keluarga Besar Bapak Agus Firmansyah"], "suka_ucapan": true, "konfirmasi_hadiah": true}'::jsonb, 'live', null) on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'k7x2', 'Ibu Ratna & Keluarga', 'keluarga', null from public.events where slug = 'contoh-serambi-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
insert into public.guests(event_id, code, name, grp, max_pax) select id, 'd4mz', 'Dimas & Pasangan', 'teman', 2 from public.events where slug = 'contoh-serambi-malam' on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;
