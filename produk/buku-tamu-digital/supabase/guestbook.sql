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
      where c.at > greatest(coalesce(p_since, now() - interval '2 minutes'), now() - interval '10 minutes')
        and not exists (select 1 from events e where e.id = c.event_id and e.config #>> '{guestbook,mati,sambutan}' = 'true')   -- sakelar pemilik: TV tidak menyapa tamu
      order by c.at limit 50) a), '[]'),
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
    if k = 'mati' and jsonb_typeof(v) = 'object' and not exists (select 1 from jsonb_each(v) m where m.key not in ('ucapan', 'tv', 'sambutan', 'foto', 'tamu', 'hadiah', 'kapsul') or jsonb_typeof(m.value) <> 'boolean') then continue; end if;
    -- Tulisan layar tamu; kunci dan batasnya sama dengan TEKS di bersama/data.js. Yang tidak dikirim = tulisan bawaan.
    if k = 'teks' and jsonb_typeof(v) = 'object' and not exists (select 1 from jsonb_each(v) m where jsonb_typeof(m.value) <> 'string' or trim(m.value #>> '{}') = '' or m.value #>> '{}' ~ '[<>]'
      or char_length(m.value #>> '{}') > coalesce(('{"ajakan":90,"kirim":24,"terima":28,"terbang":60,"tv":30,"tv_qr":32}'::jsonb ->> m.key)::int, 0)) then continue; end if;
    raise exception 'Setelan tidak valid';
  end loop;
  update events set config = jsonb_set(config, '{guestbook}', coalesce(config -> 'guestbook', '{}') || p_ubah
      || case when p_ubah ? 'mati' then jsonb_build_object('mati', coalesce(config #> '{guestbook,mati}', '{}') || (p_ubah -> 'mati')) else '{}' end
      || case when p_ubah ? 'teks' then jsonb_build_object('teks_lama', coalesce(config #> '{guestbook,teks}', '{}')) else '{}' end)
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
