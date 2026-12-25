-- Layar Acara (22 Des 2026): keadaan layar per peran + remote kru (L2) dan undian doorprize (L5).
-- Ditulis dengan "public." seperti produk lain; supabase/gabung.py mengganti ke schema "kenari". Aman diulang. Batal: BATAL-layar.sql.
-- Keamanan: layar (anon) hanya MEMBACA mode & pemenang terakhir. Semua perubahan lewat fungsi yang memeriksa kode perangkat kru
-- (device_event dengan produk 'layar-acara': kode umum diterima, kode QR digicam / kode produk lain ditolak).
-- Pola sama dengan Lagu Acara: versi anti bentrok + nomor perintah anti ketuk ganda.

create table if not exists public.layar_keadaan (
  event_id uuid not null references public.events(id) on delete cascade,
  peran text not null check (peran in ('utama', 'depan', 'booth', 'band', 'besar')),
  mode text not null check (mode ~ '^[a-z]{2,20}$'),
  versi integer not null default 1,
  diubah timestamptz not null default now(),
  primary key (event_id, peran)
);
create table if not exists public.layar_perintah_lihat (   -- anti ketuk ganda; baris > 10 menit dibersihkan saat ada perintah baru
  cmd uuid primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  dibuat timestamptz not null default now()
);
create table if not exists public.layar_undian (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  guest_id uuid references public.guests(id) on delete set null,
  nama text not null,
  hadiah text not null check (char_length(hadiah) between 1 and 60),
  ditarik timestamptz not null default now(),
  batal boolean not null default false
);
create index if not exists layar_undian_acara on public.layar_undian(event_id, ditarik desc);
alter table public.layar_keadaan enable row level security;
alter table public.layar_perintah_lihat enable row level security;
alter table public.layar_undian enable row level security;
revoke all on public.layar_keadaan, public.layar_perintah_lihat, public.layar_undian from anon, authenticated;

-- Layar membaca: mode tiap peran + pemenang undian terakhir yang tidak dibatalkan. Acara tidak ada / belum live = null.
create or replace function public.layar_baca(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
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
create or replace function public.layar_angka(p_slug text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'hadir', (select coalesce(sum(c.pax), 0)::int from guestbook_checkins c where c.event_id = e.id),
    'ucapan', (select count(*)::int from wishes w where w.event_id = e.id and not coalesce(w.hidden, false))
            + (select count(*)::int from guestbook_entries g where g.event_id = e.id and not coalesce(g.hidden, false)),
    'foto', (select count(*)::int from digicam_photos d where d.event_id = e.id and not d.hidden and d.approved and d.delete_requested_at is null)
          + (select count(*)::int from booth_photos b where b.event_id = e.id and b.status = 'tampil' and b.kind = 'foto'))
  from events e where e.slug = p_slug and e.status = 'live'
$$;

create or replace function public.layar__kru(p_slug text, p_code text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare v uuid := public.device_event(p_slug, p_code, 'layar-acara');
begin
  if v is null then raise exception 'Kode kru salah atau acara belum aktif' using errcode = '42501'; end if;
  return v;
end $$;

-- Remote kru: ganti mode satu peran, atau 'semua' (ambil alih / layar tenang). p_versi = versi yang dilihat remote; lebih lama = bentrok.
create or replace function public.layar_perintah(p_slug text, p_code text, p_peran text, p_mode text, p_versi integer, p_cmd uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := public.layar__kru(p_slug, p_code); v_baru boolean; v_kini integer; v_konflik boolean := false;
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
  return public.layar_baca(p_slug) || jsonb_build_object('konflik', v_konflik);
end $$;

-- Undian: acak dari tamu yang sudah check-in dan belum pernah ditarik (termasuk yang dibatalkan, supaya tidak terpilih lagi).
-- gen_random_uuid memakai pembangkit acak kriptografis Postgres.
create or replace function public.undian_tarik(p_slug text, p_code text, p_hadiah text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := public.layar__kru(p_slug, p_code); g record; v_id uuid; v_sisa integer;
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

create or replace function public.undian_batal(p_slug text, p_code text, p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_event uuid := public.layar__kru(p_slug, p_code);
begin
  update layar_undian set batal = true where id = p_id and event_id = v_event;
  if not found then raise exception 'Undian tidak ditemukan' using errcode = 'P0002'; end if;
end $$;

-- Catatan undian untuk pemilik (diunduh dari dasbor).
create or replace function public.undian_catatan(p_event uuid) returns table (nama text, hadiah text, ditarik timestamptz, batal boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from events where id = p_event and owner = public.uid_masuk()) then raise exception 'Hanya pemilik acara' using errcode = '42501'; end if;
  return query select u.nama, u.hadiah, u.ditarik, u.batal from layar_undian u where u.event_id = p_event order by u.ditarik;
end $$;

revoke execute on function public.layar__kru(text, text) from public, anon, authenticated;
revoke execute on function public.layar_angka(text) from public;
grant execute on function public.layar_angka(text) to anon, authenticated;
revoke execute on function public.layar_baca(text), public.layar_perintah(text, text, text, text, integer, uuid), public.undian_tarik(text, text, text),
  public.undian_batal(text, text, uuid), public.undian_catatan(uuid) from public;
grant execute on function public.layar_baca(text), public.layar_perintah(text, text, text, text, integer, uuid), public.undian_tarik(text, text, text),
  public.undian_batal(text, text, uuid) to anon, authenticated;
grant execute on function public.undian_catatan(uuid) to authenticated;
revoke execute on function public.undian_catatan(uuid) from anon;
