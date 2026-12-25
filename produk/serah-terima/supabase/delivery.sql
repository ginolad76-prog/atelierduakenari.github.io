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
