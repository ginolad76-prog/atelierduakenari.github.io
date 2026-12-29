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
  if tg_op = 'DELETE' and not exists (select 1 from public.events where id = old.event_id) then return old; end if;   -- acaranya sendiri sedang dihapus
  insert into public.riwayat(event_id, oleh, oleh_jenis, bagian, baris, sebelum, sesudah, dikembalikan_dari)
    values (coalesce(new.event_id, old.event_id), auth.uid(), public.riwayat__jenis(), 'tamu', coalesce(new.id, old.id),
            case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end, dari);
  return coalesce(new, old);
end $$;
drop trigger if exists riwayat_tamu on public.guests;
create trigger riwayat_tamu after insert or update or delete on public.guests for each row execute function public.riwayat__tamu();

-- Simpanan tamu yang dibuang dari daftar: RSVP, check-in, hadiah, dan HP-nya terhapus oleh relasi, ucapan dan kado kehilangan namanya.
-- Pemicu ini menyalin semuanya dulu, dari jalan mana pun tamu dibuang, jadi Kembalikan memunculkannya lagi utuh.
create table if not exists public.tamu_arsip (
  guest_id uuid primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  milik jsonb not null,                               -- urut dari induk: {t: tabel, k: kolom, isi: [baris]} atau {t, k, id: [id yang dilepas]}
  dibuat timestamptz not null default now()
);
create index if not exists tamu_arsip_acara on public.tamu_arsip(event_id);
alter table public.tamu_arsip enable row level security;
revoke all on public.tamu_arsip from anon, authenticated;

-- Membaca relasi yang ada di database, jadi tabel baru yang menunjuk ke tamu ikut tersimpan tanpa mengubah fungsi ini.
create or replace function public.tamu__milik(p_tabel regclass, p_id uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare f record; v jsonb; hasil jsonb := '[]';
begin
  for f in select c.conrelid::regclass t, format('%I.%I', n.nspname, r.relname) nama, a.attname kol, c.confdeltype cara,
      exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'id' and x.atttypid = 'uuid'::regtype) berid
    from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = p_tabel and cardinality(c.conkey) = 1 and c.confdeltype in ('c', 'n') order by r.relname, a.attname loop
    if f.cara = 'c' then
      execute format('select jsonb_agg(to_jsonb(x)) from %s x where x.%I = any($1)', f.nama, f.kol) into v using p_id;
      if v is not null then
        hasil := hasil || jsonb_build_object('t', f.nama, 'k', f.kol, 'isi', v);
        if f.berid then hasil := hasil || public.tamu__milik(f.t, array(select (x->>'id')::uuid from jsonb_array_elements(v) x)); end if;
      end if;
    elsif f.berid then
      execute format('select jsonb_agg(jsonb_build_object(''id'', x.id, ''ke'', x.%I)) from %s x where x.%I = any($1)', f.kol, f.nama, f.kol) into v using p_id;
      if v is not null then hasil := hasil || jsonb_build_object('t', f.nama, 'k', f.kol, 'id', v); end if;
    end if;
  end loop;
  return hasil;
end $$;
create or replace function public.tamu__arsipkan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.tamu_arsip(guest_id, event_id, milik) select old.id, old.event_id, public.tamu__milik('public.guests'::regclass, array[old.id])
    where exists (select 1 from public.events where id = old.event_id)   -- acaranya sendiri sedang dihapus: tidak ada yang perlu disimpan
    on conflict (guest_id) do update set milik = excluded.milik, dibuat = now();
  return old;
end $$;
drop trigger if exists tamu_arsipkan on public.guests;
create trigger tamu_arsipkan before delete on public.guests for each row execute function public.tamu__arsipkan();

create or replace function public.tamu__munculkan(p_tamu uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare m jsonb; v jsonb; f record; kol text; penghalang text;
begin
  for m in select x from public.tamu_arsip a, jsonb_array_elements(a.milik) with ordinality e(x, n) where a.guest_id = p_tamu order by n loop
    if m ? 'isi' then
      v := m -> 'isi';
      -- tablet atau HP kru yang tercatat bisa sudah dihapus sejak itu: penunjuknya dikosongkan, barisnya tetap kembali
      for f in select a.attname kol, format('%I.%I', n.nspname, r.relname) induk, b.attname kunci from pg_constraint c join pg_class r on r.oid = c.confrelid join pg_namespace n on n.oid = r.relnamespace
          join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1]
        where c.contype = 'f' and c.conrelid = (m->>'t')::regclass and cardinality(c.conkey) = 1 and c.confdeltype = 'n' loop
        execute format('select jsonb_agg(case when x->>%1$L is null or exists (select 1 from %2$s p where p.%3$I::text = x->>%1$L) then x else x || jsonb_build_object(%1$L, null) end) from jsonb_array_elements($1) x',
          f.kol, f.induk, f.kunci) into v using v;
      end loop;
      select string_agg(format('%I', a.attname), ', ') into kol from pg_attribute a
        where a.attrelid = (m->>'t')::regclass and a.attnum > 0 and not a.attisdropped and v->0 ? a.attname::text;
      begin
        execute format('insert into %s (%s) overriding system value select %s from jsonb_populate_recordset(null::%s, $1)', m->>'t', kol, kol, m->>'t') using v;
      exception when unique_violation then   -- tidak dilewati diam-diam: tamunya tetap tersembunyi dan simpanannya utuh
        get stacked diagnostics penghalang = constraint_name;
        if penghalang = 'guestbook_gifts_nomor' then
          raise exception 'Nomor hadiah % sudah dipakai catatan lain. Ganti nomor itu dulu, lalu munculkan tamu ini lagi.',
            (select string_agg(x->>'nomor', ', ') from jsonb_array_elements(v) x where exists (select 1 from public.guestbook_gifts h where h.event_id = (x->>'event_id')::uuid and h.nomor = x->>'nomor')) using errcode = 'P0001';
        end if;
        raise exception 'Jawaban tamu ini bentrok dengan catatan yang lebih baru, jadi belum dimunculkan. Simpanannya tetap ada.' using errcode = 'P0001';
      end;
    else
      execute format('update %s t set %I = (x->>''ke'')::uuid from jsonb_array_elements($1) x where t.id = (x->>''id'')::uuid and t.%I is null', m->>'t', m->>'k', m->>'k') using m->'id';
    end if;
  end loop;
  delete from public.tamu_arsip where guest_id = p_tamu;
end $$;

-- Isi bagian itu saat ini. null = tidak ada.
create or replace function public.riwayat__kini(r public.riwayat) returns jsonb language sql stable security definer set search_path = public as $$
  select nullif(case when r.bagian = 'tamu' then (select to_jsonb(g) from public.guests g where g.id = r.baris and g.event_id = r.event_id)
    when r.bagian = 'status' then (select to_jsonb(e.status) from public.events e where e.id = r.event_id)
    -- tema kembali bersama warnanya; warna yang sudah diubah lagi ikut disebut, jadi tidak tertimpa diam-diam
    when r.bagian = 'style' then (select case when w.id is null or e.config -> 'theme' is not distinct from w.sesudah or e.config -> 'theme' is not distinct from w.sebelum then to_jsonb(e.style)
        else jsonb_build_object('style', e.style, 'theme', e.config -> 'theme') end
      from public.events e left join public.riwayat w on w.event_id = e.id and w.bagian = 'config.theme' and w.dibuat = r.dibuat where e.id = r.event_id)
    else (select e.config -> substr(r.bagian, 8) from public.events e where e.id = r.event_id) end, 'null')
$$;
-- Untuk tamu yang diubah, yang dibandingkan hanya kolom yang berubah di baris riwayat itu.
create or replace function public.riwayat__sorot(r public.riwayat, p jsonb) returns jsonb language sql immutable set search_path = public as $$
  select case when r.bagian <> 'tamu' or p is null or r.sebelum is null or r.sesudah is null then nullif(p, 'null')
    else (select coalesce(jsonb_object_agg(k, p -> k), '{}') from jsonb_object_keys(r.sebelum || r.sesudah) k where r.sebelum -> k is distinct from r.sesudah -> k) end
$$;

-- "sekarang" = isi saat ini, supaya layar memperingatkan sebelum menimpa (bentuk sama dengan riwayat Isi Website Koi dan Cek Barang).
drop function if exists public.riwayat_daftar(uuid);
create or replace function public.riwayat_daftar(p_event uuid) returns table (id bigint, oleh uuid, oleh_nama text, oleh_jenis text, bagian text, baris uuid,
  sebelum jsonb, sesudah jsonb, dikembalikan_dari bigint, dibuat timestamptz, sekarang jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.boleh_acara(p_event) then raise exception 'Tidak boleh melihat acara ini' using errcode = '42501'; end if;
  return query select r.id, r.oleh, coalesce(nullif(s.nama, ''), case when public.is_pemilik() then u.email::text end, r.oleh_jenis) /* email hanya untuk pemilik */, r.oleh_jenis, r.bagian, r.baris, r.sebelum, r.sesudah, r.dikembalikan_dari, r.dibuat,
    public.riwayat__kini(r)
    from public.riwayat r left join public.staf s on s.user_id = r.oleh left join auth.users u on u.id = r.oleh
    where r.event_id = p_event order by r.dibuat desc, r.id desc limit 500;
end $$;

-- Kembalikan satu baris riwayat ke isi "sebelum". Kembalikan sendiri ikut tercatat (dikembalikan_dari), jadi bisa dibatalkan.
-- p_sekarang = isi yang dilihat pemilik saat menyetujui. Isi yang sudah diubah lagi hanya ditimpa kalau pemilik menyetujui isi itu;
-- layar lama yang tidak mengirimnya ditolak, bukan menimpa diam-diam.
drop function if exists public.riwayat_kembalikan(bigint);
create or replace function public.riwayat_kembalikan(p_id bigint, p_sekarang jsonb default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r public.riwayat; k text; kini jsonb;
begin
  select * into r from public.riwayat where id = p_id;
  if r.id is null or not public.boleh_acara(r.event_id) then raise exception 'Tidak boleh mengubah acara ini' using errcode = '42501'; end if;
  perform 1 from public.events where id = r.event_id for update;
  perform 1 from public.guests where id = r.baris for update;
  kini := public.riwayat__sorot(r, public.riwayat__kini(r));
  if kini is not null and kini is distinct from public.riwayat__sorot(r, r.sesudah) and kini is distinct from public.riwayat__sorot(r, p_sekarang) then
    raise exception 'Bagian ini sudah diubah lagi. Muat ulang riwayat dan lihat isi terbarunya dulu.' using errcode = 'P0001';
  end if;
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
      delete from public.guests where id = r.baris and event_id = r.event_id;   -- jawabannya disimpan pemicu tamu_arsipkan
    elsif kini is not null then
      update public.guests g set code = x.code, name = x.name, grp = x.grp, max_pax = x.max_pax, phone = x.phone, sent_at = x.sent_at
        from public.guests l, jsonb_populate_record(l, public.riwayat__sorot(r, r.sebelum)) x where l.id = r.baris and g.id = r.baris and g.event_id = r.event_id;
    else
      if exists (select 1 from public.guests where event_id = r.event_id and code = r.sebelum ->> 'code') then
        raise exception 'Kode undangan tamu ini sudah dipakai tamu lain. Ganti dulu link tamu yang lain itu.' using errcode = 'P0001';
      end if;
      insert into public.guests select * from jsonb_populate_record(null::public.guests, r.sebelum) x where x.event_id = r.event_id;
      perform public.tamu__munculkan(r.baris);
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
  -- Simpanan tamu tersembunyi mengikuti batas simpan Buku Tamu bila itu lebih pendek; foto hadiahnya ikut dibuang dari penyimpanan.
  with lewat as (delete from public.tamu_arsip a using public.events e
      where e.id = a.event_id and left(e.config ->> 'date', 10) ~ '^\d{4}-\d{2}-\d{2}$'
        and left(e.config ->> 'date', 10)::date + least(60, coalesce(nullif(e.config #>> '{guestbook,hapus_hari}', '')::int, 90)) < (now() at time zone 'Asia/Makassar')::date
      returning a.event_id, a.milik)
  insert into public.gb_hapus_r2(r2_key, event_id) select distinct h ->> 'r2_key', l.event_id
    from lewat l, jsonb_array_elements(l.milik) m, jsonb_array_elements(coalesce(m -> 'isi', '[]')) h
    where m ->> 't' like '%.guestbook_gifts' and h ->> 'r2_key' is not null on conflict do nothing;
  return n;
end $$;

-- Fungsi pembantu & pemicu tidak dipanggil langsung dari luar.
revoke execute on function public.staf__hanya_pemilik(), public.riwayat__jenis(), public.riwayat__acara(), public.riwayat__tamu(),
  public.tamu__milik(regclass, uuid[]), public.tamu__arsipkan(), public.tamu__munculkan(uuid), public.riwayat__kini(public.riwayat), public.riwayat__sorot(public.riwayat, jsonb) from anon, authenticated, public;
revoke execute on function public.peran_saya(), public.boleh(text[]), public.boleh_acara(uuid), public.boleh_uang(), public.staf_tambah(text, text, text),
  public.staf_ubah(uuid, text, boolean), public.staf_cabut(uuid), public.staf_tugaskan(uuid, uuid, boolean), public.staf_daftar(),
  public.riwayat_daftar(uuid), public.riwayat_kembalikan(bigint, jsonb), public.riwayat_bersihkan() from anon, public;
grant execute on function public.peran_saya(), public.boleh(text[]), public.boleh_acara(uuid), public.boleh_uang(), public.staf_tambah(text, text, text),
  public.staf_ubah(uuid, text, boolean), public.staf_cabut(uuid), public.staf_tugaskan(uuid, uuid, boolean), public.staf_daftar(),
  public.riwayat_daftar(uuid), public.riwayat_kembalikan(bigint, jsonb), public.riwayat_bersihkan() to authenticated;
