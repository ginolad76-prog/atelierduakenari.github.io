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
  select id into v_event from events where slug = p_slug and owner = auth.uid();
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

-- ---------- TV: ucapan baru sejak p_since + daftar id yang disembunyikan ----------
create or replace function public.gb_tv_feed(p_slug text, p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with ev as (
    select id, coalesce((config #>> '{guestbook,approval}')::boolean, false) as approval
    from events where slug = p_slug and status = 'live' and config->'paket' ? 'buku-tamu-digital'
  ), vis as (
    select w.id, case when w.anon then null else w.name end as name, w.body as text,
           greatest(w.created_at, coalesce(m.approved_at, w.created_at)) as at
    from wishes w join ev on ev.id = w.event_id
    left join guestbook_moderation m on m.wish_id = w.id
    where not w.hidden and (not ev.approval or m.wish_id is not null)
  )
  select case when not exists (select 1 from ev) then null else jsonb_build_object(
    'now', now(),
    'items', coalesce((select jsonb_agg(v order by v.at) from (select * from vis where at > coalesce(p_since, '-infinity') order by at limit 300) v), '[]'),
    'hidden', coalesce((select jsonb_agg(w.id) from (select w.id from wishes w join ev on ev.id = w.event_id where w.hidden limit 2000) w), '[]'),
    'arrivals', coalesce((select jsonb_agg(a order by a.at) from (
      select c.id, g.name, c.at from guestbook_checkins c join ev on ev.id = c.event_id join guests g on g.id = c.guest_id
      where c.at > greatest(coalesce(p_since, now() - interval '2 minutes'), now() - interval '10 minutes') order by c.at limit 50) a), '[]')
  ) end;
$$;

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

revoke all on function public.guestbook_new_key(text), public.gb_event_by_key(text,text), public.gb_tv_feed(text,timestamptz),
  public.gb_mod_list(text,text), public.gb_mod_set(text,text,uuid,text), public.gb_mod_approval(text,text,boolean), public.gb_book(text,text) from public, anon, authenticated;
-- Supabase memberi anon hak execute secara default, jadi dicabut eksplisit di atas lalu diberi lagi seperlunya.
grant execute on function public.gb_tv_feed(text,timestamptz), public.gb_mod_list(text,text), public.gb_mod_set(text,text,uuid,text),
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
  where e.owner = auth.uid() and not t.terkirim and t.kirim_pada <= current_date + greatest(0, least(p_days, 366))
  group by e.slug, e.config->'names' order by 3;
$$;
create or replace function public.gb_capsule_mark_sent(p_slug text)
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  update time_capsule t set terkirim = true from events e
   where e.id = t.event_id and e.slug = p_slug and e.owner = auth.uid() and not t.terkirim;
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
create or replace function public.gb_tv_feed(p_slug text, p_since timestamptz default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with ev as (
    select id, coalesce((config #>> '{guestbook,approval}')::boolean, false) as approval
    from events where slug = p_slug and status = 'live' and config->'paket' ? 'buku-tamu-digital'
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
  select case when not exists (select 1 from ev) then null else jsonb_build_object(
    'now', now(),
    'items', coalesce((select jsonb_agg(v order by v.at) from (select * from vis where at > coalesce(p_since, '-infinity') order by at limit 300) v), '[]'),
    'hidden', coalesce((select jsonb_agg(w.id) from (select w.id from wishes w join ev on ev.id = w.event_id where w.hidden limit 2000) w), '[]'),
    'arrivals', coalesce((select jsonb_agg(a order by a.at) from (
      select c.id, g.name, c.at from guestbook_checkins c join ev on ev.id = c.event_id join guests g on g.id = c.guest_id
      where c.at > greatest(coalesce(p_since, now() - interval '2 minutes'), now() - interval '10 minutes') order by c.at limit 50) a), '[]'),
    'hadir', (select count(*) from guestbook_checkins c join ev on ev.id = c.event_id)
  ) end;
$$;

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
-- Penerima tamu banyak pos, tahap 1 (pemilik 20-22 Des 2026): pos (A-D) dari label perangkat ("Pos A", "Pos A2"),
-- nomor hadiah berawalan pos (A-38) yang sama dengan stempel fisik, mode tamu Santai/Private, pihak tamu.
-- Rancangan: RANCANGAN/kenari/buku-tamu/SKETSA-TAHAP-1-HP-USHER.md. Kolom baru hanya di tabel buku tamu (bukan events/guests).
-- =====================================================================================
alter table public.guestbook_checkins add column if not exists pihak text check (pihak in ('pria', 'wanita', 'keluarga', 'teman'));
alter table public.guestbook_checkins add column if not exists izin boolean not null default false;   -- mode Private: diizinkan tuan rumah
alter table public.guestbook_gifts add column if not exists nomor text check (nomor ~ '^[A-D][1-9]?-[0-9]{1,4}$');
create unique index if not exists guestbook_gifts_nomor on public.guestbook_gifts(event_id, nomor) where nomor is not null;

-- Pos perangkat dari labelnya: "Pos A" -> A, "Pos B2" -> B2 (dua HP di satu pos tidak bertabrakan saat tanpa sinyal).
create or replace function public.gb__pos(p_label text) returns text language sql immutable as $$
  select upper((regexp_match(coalesce(p_label, ''), '^\s*pos\s+([a-d][1-9]?)\M', 'i'))[1]);
$$;

-- Info awal HP usher: pos, mode tamu, dan nomor hadiah terbesar yang sudah dipakai pos ini (untuk saran nomor berikutnya).
create or replace function public.gb_meja_info(p_slug text, p_device text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare m record; v_pos text;
begin
  select * into m from gb__meja(p_slug, p_device);
  select gb__pos(label) into v_pos from event_devices where id = m.v_device;
  return jsonb_build_object('pos', v_pos,
    'mode', case when (select config #>> '{guestbook,mode_tamu}' from events where id = m.v_event) = 'private' then 'private' else 'santai' end,
    'nomor', coalesce((select max(split_part(nomor, '-', 2)::int) from guestbook_gifts where event_id = m.v_event and split_part(nomor, '-', 1) = v_pos), 0));
end $$;

drop function if exists public.gb_meja_catat(text,text,uuid,text,text,text,int);
create or replace function public.gb_meja_catat(p_slug text, p_device text, p_id uuid, p_code text, p_nama text, p_asal text, p_pax int,
  p_pihak text default null, p_izin boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare m record; v_guest uuid; v_name text; v_id uuid; v_first boolean; v_pax int := least(greatest(coalesce(p_pax, 1), 1), 50); v_awal record;
begin
  select * into m from gb__meja(p_slug, p_device);
  if p_pihak is not null and p_pihak not in ('pria', 'wanita', 'keluarga', 'teman') then raise exception 'Pihak tidak valid'; end if;
  if nullif(btrim(coalesce(p_code, '')), '') is not null then
    select id, name into v_guest, v_name from guests where event_id = m.v_event and code = lower(btrim(p_code));
    if v_guest is null then raise exception 'Kode tamu tidak ditemukan'; end if;
    insert into guestbook_checkins as c (id, event_id, guest_id, pax, perangkat_id, pihak) values (coalesce(p_id, gen_random_uuid()), m.v_event, v_guest, v_pax, m.v_device, p_pihak)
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
    insert into guestbook_checkins as c (id, event_id, nama, asal, pax, perangkat_id, pihak, izin) values (p_id, m.v_event, v_name, p_asal, v_pax, m.v_device, p_pihak, coalesce(p_izin, false))
      on conflict (id) do update set pax = excluded.pax, pihak = coalesce(excluded.pihak, c.pihak) where c.event_id = m.v_event
      returning c.id, (xmax = 0) into v_id, v_first;
    if v_id is null then raise exception 'Id tidak valid'; end if;
  end if;
  select gb__pos(d.label) as pos, c.at into v_awal from guestbook_checkins c left join event_devices d on d.id = c.perangkat_id where c.id = v_id;
  return jsonb_build_object('id', v_id, 'name', v_name, 'first', v_first,
    'hadiah', (select count(*) from guestbook_gifts where checkin_id = v_id),
    'pos_awal', v_awal.pos, 'at_awal', v_awal.at);   -- "Sudah tercatat di Pos B, 19.42"
end $$;

drop function if exists public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint);
create or replace function public.gb_meja_hadiah(p_slug text, p_device text, p_id uuid, p_checkin uuid, p_jenis text, p_r2_key text, p_catatan text, p_nominal bigint,
  p_nomor text default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare m record; v_nominal boolean; v_pos text; v_nomor text := nullif(upper(btrim(coalesce(p_nomor, ''))), '');
begin
  select * into m from gb__meja(p_slug, p_device);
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
  insert into guestbook_gifts(id, event_id, checkin_id, jenis, r2_key, catatan, nominal, perangkat_id, nomor)
    values (p_id, m.v_event, p_checkin, p_jenis, p_r2_key, nullif(btrim(coalesce(p_catatan, '')), ''),
            case when v_nominal and p_nominal >= 0 then p_nominal end, m.v_device, v_nomor)
    on conflict (id) do nothing;
  return p_id;
end $$;

-- Rekap pengantin: + pos, pihak, izin, nomor hadiah.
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
        d.label as perangkat, gb__pos(d.label) as pos, c.pihak, c.izin,
        coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'jenis', h.jenis, 'r2_key', h.r2_key, 'catatan', h.catatan,
          'nominal', h.nominal, 'nomor', h.nomor, 'at', h.created_at) order by h.created_at) from guestbook_gifts h where h.checkin_id = c.id), '[]') as hadiah
      from guestbook_checkins c left join guests g on g.id = c.guest_id left join event_devices d on d.id = c.perangkat_id
      where c.event_id = v_event) x), '[]'));
end $$;

-- Pengantin memilih mode tamu (kode moderasi): Santai = semua boleh masuk, Private = hanya yang ada di daftar.
create or replace function public.gb_mod_mode_tamu(p_slug text, p_key text, p_mode text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := gb_event_by_key(p_slug, p_key);
begin
  if v_event is null then raise exception 'Kode moderasi salah'; end if;
  if p_mode not in ('santai', 'private') then raise exception 'Mode tidak valid'; end if;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook', '{}') || jsonb_build_object('mode_tamu', p_mode)) where id = v_event;
  return p_mode;
end $$;

revoke all on function public.gb__pos(text), public.gb_meja_info(text,text), public.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean),
  public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text), public.gb_meja_rekap(text,text), public.gb_mod_mode_tamu(text,text,text)
  from public, anon, authenticated;
grant execute on function public.gb_meja_info(text,text), public.gb_meja_catat(text,text,uuid,text,text,text,int,text,boolean),
  public.gb_meja_hadiah(text,text,uuid,uuid,text,text,text,bigint,text), public.gb_meja_rekap(text,text), public.gb_mod_mode_tamu(text,text,text)
  to anon, authenticated;
