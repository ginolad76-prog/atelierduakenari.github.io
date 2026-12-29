-- Satu dasbor Kenari (T4 + T5, 22 Des 2026): peran staf (pemilik / manajer / admin) + riwayat ubahan & Kembalikan.
-- Ditulis dengan "public." seperti produk lain; supabase/gabung.py mengganti ke schema "kenari". Aman diulang.
-- Kesepakatan dengan chat Koi · Satu dasbor pemilik: nama staf, peran_saya(), boleh(text[]) (RANCANGAN/kenari/satu-dasbor).
-- Keamanan: semua akses lewat fungsi security definer yang memeriksa peran di server; tabel staf, staf_acara, riwayat
-- ber-RLS TANPA policy (tidak terbaca langsung oleh siapa pun selain service role). Batal: BATAL-staf.sql.

-- ---------- T4: staf & tugas per acara ----------
create table if not exists public.staf (
  user_id uuid primary key references auth.users(id) on delete cascade,
  peran text not null check (peran in ('manajer', 'admin')),
  nama text not null default '' check (char_length(nama) <= 60),
  uang_nyala boolean not null default false,          -- manajer boleh melihat uang hanya bila pemilik menyalakan; admin tidak pernah
  dicabut timestamptz,                                -- terisi = tidak punya akses lagi (diperiksa di setiap panggilan)
  dibuat timestamptz not null default now()
);
create table if not exists public.staf_acara (        -- admin hanya melihat acara yang ditugaskan (riset 13.1)
  user_id uuid not null references public.staf(user_id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  dibuat timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table public.staf enable row level security;
alter table public.staf_acara enable row level security;
revoke all on public.staf, public.staf_acara from anon, authenticated;

create or replace function public.peran_saya() returns text language sql stable security definer set search_path = public as $$
  select case when public.uid_masuk() is null then null
              when public.is_pemilik() then 'pemilik'
              else (select s.peran from public.staf s where s.user_id = auth.uid() and s.dicabut is null) end
$$;
create or replace function public.boleh(p_peran text[]) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_pemilik() or public.peran_saya() = any(p_peran), false)
$$;
create or replace function public.boleh_acara(p_event uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_pemilik()
    or public.peran_saya() = 'manajer'
    or (public.peran_saya() = 'admin' and exists (select 1 from public.staf_acara a where a.user_id = auth.uid() and a.event_id = p_event)), false)
$$;
create or replace function public.boleh_uang() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.is_pemilik()
    or exists (select 1 from public.staf s where s.user_id = public.uid_masuk() and s.dicabut is null and s.peran = 'manajer' and s.uang_nyala), false)
$$;

create or replace function public.staf__hanya_pemilik() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik yang mengatur staf' using errcode = '42501'; end if;
end $$;

-- Akun staf dibuat dulu di Supabase (Authentication > Add user) atau lewat undangan email; di sini hanya diberi peran.
create or replace function public.staf_tambah(p_email text, p_peran text, p_nama text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare u uuid;
begin
  perform public.staf__hanya_pemilik();
  if p_peran not in ('manajer', 'admin') then raise exception 'Peran harus manajer atau admin' using errcode = '22023'; end if;
  select id into u from auth.users where lower(email) = lower(trim(coalesce(p_email, '')));
  if u is null then raise exception 'Email ini belum punya akun. Buat akunnya dulu, lalu tambahkan lagi.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.pemilik where user_id = u) then raise exception 'Akun ini sudah pemilik' using errcode = '22023'; end if;
  insert into public.staf(user_id, peran, nama) values (u, p_peran, left(trim(coalesce(p_nama, '')), 60))
    on conflict (user_id) do update set peran = excluded.peran, nama = excluded.nama, dicabut = null, uang_nyala = false;
  return u;
end $$;
create or replace function public.staf_ubah(p_user uuid, p_peran text, p_uang boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.staf__hanya_pemilik();
  if p_peran not in ('manajer', 'admin') then raise exception 'Peran harus manajer atau admin' using errcode = '22023'; end if;
  update public.staf set peran = p_peran, uang_nyala = coalesce(p_uang, false) and p_peran = 'manajer' where user_id = p_user;
  if not found then raise exception 'Staf tidak ditemukan' using errcode = 'P0002'; end if;
end $$;
create or replace function public.staf_cabut(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.staf__hanya_pemilik();
  update public.staf set dicabut = now(), uang_nyala = false where user_id = p_user and dicabut is null;
  delete from public.staf_acara where user_id = p_user;
end $$;
create or replace function public.staf_tugaskan(p_user uuid, p_event uuid, p_nyala boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.staf__hanya_pemilik();
  if p_nyala then
    insert into public.staf_acara(user_id, event_id) select p_user, p_event
      where exists (select 1 from public.staf where user_id = p_user and dicabut is null) on conflict do nothing;
  else
    delete from public.staf_acara where user_id = p_user and event_id = p_event;
  end if;
end $$;
create or replace function public.staf_daftar() returns table (user_id uuid, email text, nama text, peran text, uang_nyala boolean, dicabut timestamptz, acara uuid[])
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.staf__hanya_pemilik();
  return query select s.user_id, u.email::text, s.nama, s.peran, s.uang_nyala, s.dicabut,
    coalesce((select array_agg(a.event_id) from public.staf_acara a where a.user_id = s.user_id), '{}')
    from public.staf s join auth.users u on u.id = s.user_id order by s.dicabut nulls first, s.dibuat;
end $$;

-- ---------- T4b (izin pemilik 23 Des): staf MEMBACA acara & tamu sesuai peran. Hanya SELECT: mengubah tetap pemilik. ----------
-- Manajer: semua acara; admin: acara yang dicentang; dicabut: tidak ada. Uang ada di tabel lain (pesanan/tagihan/pembayaran), tidak ikut.
drop policy if exists staf_baca_events on public.events;
create policy staf_baca_events on public.events for select to authenticated
  using (public.peran_saya() in ('manajer', 'admin') and public.boleh_acara(id));
drop policy if exists staf_baca_guests on public.guests;
create policy staf_baca_guests on public.guests for select to authenticated
  using (public.peran_saya() in ('manajer', 'admin') and public.boleh_acara(event_id));

-- ---------- T5: riwayat ubahan (siapa, kapan, bagian, isi lama, isi baru) + Kembalikan ----------
create table if not exists public.riwayat (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  oleh uuid,                                          -- akun yang mengubah; kosong = pengantin (lewat fungsi server) atau sistem
  oleh_jenis text not null check (oleh_jenis in ('pemilik', 'manajer', 'admin', 'pengantin', 'sistem')),
  bagian text not null check (char_length(bagian) <= 80),   -- 'config.<kunci>', 'status', 'style', 'tamu'
  baris uuid,                                         -- id tamu untuk bagian 'tamu'
  sebelum jsonb,
  sesudah jsonb,
  dikembalikan_dari bigint references public.riwayat(id) on delete set null,
  dibuat timestamptz not null default now()
);
create index if not exists riwayat_acara on public.riwayat(event_id, dibuat desc);
alter table public.riwayat enable row level security;
revoke all on public.riwayat from anon, authenticated;

-- Siapa yang mengubah: akun yang masuk selalu dicatat dengan perannya sendiri (tidak bisa menyamar sebagai pengantin);
-- tanpa akun, fungsi server pengantin menandai dirinya lewat set_config('kenari.oleh', 'pengantin', true).
create or replace function public.riwayat__jenis() returns text language sql stable security definer set search_path = public as $$
  select case when auth.uid() is not null then coalesce(public.peran_saya(), 'sistem')
              when current_setting('kenari.oleh', true) = 'pengantin' then 'pengantin' else 'sistem' end
$$;
create or replace function public.riwayat__acara() returns trigger language plpgsql security definer set search_path = public as $$
declare k text; j text := public.riwayat__jenis(); dari bigint := nullif(current_setting('kenari.kembali', true), '')::bigint;
begin
  for k in select x from jsonb_object_keys(coalesce(old.config, '{}') || coalesce(new.config, '{}')) x loop
    if old.config -> k is distinct from new.config -> k then
      insert into public.riwayat(event_id, oleh, oleh_jenis, bagian, sebelum, sesudah, dikembalikan_dari)
        values (new.id, auth.uid(), j, 'config.' || left(k, 70), old.config -> k, new.config -> k, dari);
    end if;
  end loop;
  if old.status is distinct from new.status then
    insert into public.riwayat(event_id, oleh, oleh_jenis, bagian, sebelum, sesudah, dikembalikan_dari)
      values (new.id, auth.uid(), j, 'status', to_jsonb(old.status), to_jsonb(new.status), dari);
  end if;
  if old.style is distinct from new.style then
    insert into public.riwayat(event_id, oleh, oleh_jenis, bagian, sebelum, sesudah, dikembalikan_dari)
      values (new.id, auth.uid(), j, 'style', to_jsonb(old.style), to_jsonb(new.style), dari);
  end if;
  return new;
end $$;
drop trigger if exists riwayat_acara on public.events;
create trigger riwayat_acara after update of config, status, style on public.events for each row execute function public.riwayat__acara();

create or replace function public.riwayat__tamu() returns trigger language plpgsql security definer set search_path = public as $$
declare dari bigint := nullif(current_setting('kenari.kembali', true), '')::bigint;
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then return new; end if;
  insert into public.riwayat(event_id, oleh, oleh_jenis, bagian, baris, sebelum, sesudah, dikembalikan_dari)
    values (coalesce(new.event_id, old.event_id), auth.uid(), public.riwayat__jenis(), 'tamu', coalesce(new.id, old.id),
            case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end, dari);
  return coalesce(new, old);
end $$;
drop trigger if exists riwayat_tamu on public.guests;
create trigger riwayat_tamu after insert or update or delete on public.guests for each row execute function public.riwayat__tamu();

create or replace function public.riwayat_daftar(p_event uuid) returns table (id bigint, oleh uuid, oleh_nama text, oleh_jenis text, bagian text, baris uuid,
  sebelum jsonb, sesudah jsonb, dikembalikan_dari bigint, dibuat timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.boleh_acara(p_event) then raise exception 'Tidak boleh melihat acara ini' using errcode = '42501'; end if;
  return query select r.id, r.oleh, coalesce(nullif(s.nama, ''), case when public.is_pemilik() then u.email::text end, r.oleh_jenis) /* email hanya untuk pemilik */, r.oleh_jenis, r.bagian, r.baris, r.sebelum, r.sesudah, r.dikembalikan_dari, r.dibuat
    from public.riwayat r left join public.staf s on s.user_id = r.oleh left join auth.users u on u.id = r.oleh
    where r.event_id = p_event order by r.dibuat desc, r.id desc limit 500;
end $$;

-- Kembalikan satu baris riwayat ke isi "sebelum". Kembalikan sendiri ikut tercatat (dikembalikan_dari), jadi bisa dibatalkan.
create or replace function public.riwayat_kembalikan(p_id bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r public.riwayat; k text;
begin
  select * into r from public.riwayat where id = p_id;
  if r.id is null or not public.boleh_acara(r.event_id) then raise exception 'Tidak boleh mengubah acara ini' using errcode = '42501'; end if;
  perform set_config('kenari.kembali', r.id::text, true);
  if r.bagian like 'config.%' then
    k := substr(r.bagian, 8);
    update public.events set config = case when r.sebelum is null then config - k else jsonb_set(config, array[k], r.sebelum, true) end where id = r.event_id;
  elsif r.bagian = 'status' then
    update public.events set status = r.sebelum #>> '{}' where id = r.event_id;
  elsif r.bagian = 'style' then
    -- tema dan warnanya diganti dalam satu simpanan (waktu tercatat sama), jadi keduanya kembali bersama
    update public.events e set style = r.sebelum #>> '{}',
        config = case when w.id is null then e.config when w.sebelum is null then e.config - 'theme' else jsonb_set(e.config, '{theme}', w.sebelum, true) end
      from (select 1) x left join public.riwayat w on w.event_id = r.event_id and w.bagian = 'config.theme' and w.dibuat = r.dibuat
      where e.id = r.event_id;
  elsif r.bagian = 'tamu' then
    if r.sebelum is null then
      delete from public.guests where id = r.baris and event_id = r.event_id;
    elsif exists (select 1 from public.guests where id = r.baris) then
      update public.guests g set code = x.code, name = x.name, grp = x.grp, max_pax = x.max_pax, phone = x.phone, sent_at = x.sent_at
        from jsonb_populate_record(null::public.guests, r.sebelum) x where g.id = r.baris and g.event_id = r.event_id;
    else
      insert into public.guests select * from jsonb_populate_record(null::public.guests, r.sebelum) x where x.event_id = r.event_id;
    end if;
  else
    raise exception 'Bagian ini tidak bisa dikembalikan' using errcode = '22023';
  end if;
  perform set_config('kenari.kembali', '', true);
end $$;

-- Simpan riwayat sampai kira-kira serah terima + 30 hari.
-- shortcut: patokannya tanggal acara + 60 hari (serah terima biasanya <30 hari); ganti ke tanggal serah terima asli bila sudah tercatat.
create or replace function public.riwayat_bersihkan() returns integer
language plpgsql volatile security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  delete from public.riwayat r using public.events e
    where e.id = r.event_id and (e.config ->> 'date') is not null
      and left(e.config ->> 'date', 10) ~ '^\d{4}-\d{2}-\d{2}$' and left(e.config ->> 'date', 10)::date < current_date - 60;
  get diagnostics n = row_count;
  return n;
end $$;

-- Fungsi pembantu & pemicu tidak dipanggil langsung dari luar.
revoke execute on function public.staf__hanya_pemilik(), public.riwayat__jenis(), public.riwayat__acara(), public.riwayat__tamu() from anon, authenticated, public;
revoke execute on function public.peran_saya(), public.boleh(text[]), public.boleh_acara(uuid), public.boleh_uang(), public.staf_tambah(text, text, text),
  public.staf_ubah(uuid, text, boolean), public.staf_cabut(uuid), public.staf_tugaskan(uuid, uuid, boolean), public.staf_daftar(),
  public.riwayat_daftar(uuid), public.riwayat_kembalikan(bigint), public.riwayat_bersihkan() from anon, public;
grant execute on function public.peran_saya(), public.boleh(text[]), public.boleh_acara(uuid), public.boleh_uang(), public.staf_tambah(text, text, text),
  public.staf_ubah(uuid, text, boolean), public.staf_cabut(uuid), public.staf_tugaskan(uuid, uuid, boolean), public.staf_daftar(),
  public.riwayat_daftar(uuid), public.riwayat_kembalikan(bigint), public.riwayat_bersihkan() to authenticated;
