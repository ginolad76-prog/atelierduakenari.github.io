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
