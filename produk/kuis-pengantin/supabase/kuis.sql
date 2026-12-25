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
create or replace function public.kuis__pilihan_ok(p text[]) returns boolean language sql immutable as $$
  select cardinality(p) between 2 and 4 and coalesce((select bool_and(x is not null and char_length(btrim(x)) between 1 and 40) from unnest(p) x), false)
$$;

create table if not exists public.kuis_soal (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  urut smallint not null check (urut between 1 and 10),
  teks text not null check (char_length(teks) between 3 and 140),
  pilihan text[] not null check (public.kuis__pilihan_ok(pilihan)),
  benar smallint not null check (benar >= 0 and benar < cardinality(pilihan)),
  unique (event_id, urut)
);
create table if not exists public.kuis_sesi (
  event_id uuid primary key references public.events(id) on delete cascade,
  kunci_hash text,                                                              -- kode kru (bcrypt); kode asli hanya tampil sekali
  tahap text not null default 'tutup' check (tahap in ('tutup', 'tunggu', 'soal', 'kunci', 'juara', 'selesai')),
  -- tutup = TV Digicam biasa; tunggu = TV menampilkan QR kuis; soal/kunci = per soal; juara = 3 besar; selesai = kembali ke Digicam, hasil tetap
  soal_ke smallint not null default 0 check (soal_ke between 0 and 10),
  mulai timestamptz,                                                            -- saat soal ini muncul di TV
  kuota_juara smallint not null default 3 check (kuota_juara between 1 and 10),
  diubah timestamptz not null default now()
);
create table if not exists public.kuis_peserta (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  sesi_hash text not null,                                                      -- hash sesi acak di HP tamu, bukan data pribadi
  nama text not null check (char_length(nama) between 1 and 30),
  kode text not null check (kode ~ '^[0-9]{4}$'),                               -- ditunjukkan juara di pelaminan
  dibuat timestamptz not null default now(),
  unique (event_id, sesi_hash)
);
create table if not exists public.kuis_jawab (
  peserta_id uuid not null references public.kuis_peserta(id) on delete cascade,
  soal_ke smallint not null,
  event_id uuid not null references public.events(id) on delete cascade,
  pilih smallint not null check (pilih between 0 and 3),
  benar boolean not null,
  skor int not null check (skor between 0 and 1000),
  dijawab timestamptz not null default now(),
  primary key (peserta_id, soal_ke)
);
create index if not exists kuis_jawab_acara on public.kuis_jawab (event_id, soal_ke);

-- ---------- Hak: hanya pemilik membaca/menulis tabel ----------
do $$
declare t text;
begin
  foreach t in array array['kuis_soal', 'kuis_sesi', 'kuis_peserta', 'kuis_jawab'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists kuis_pemilik on public.%I', t);
    execute format('create policy kuis_pemilik on public.%I for all to authenticated using (public.is_pemilik()) with check (public.is_pemilik())', t);
  end loop;
end $$;
-- Kode kru (kunci_hash) tidak bisa dibaca/diubah langsung, juga oleh pemilik: hanya lewat kuis_kunci_baru.
revoke all on public.kuis_sesi from authenticated;
grant select (event_id, tahap, soal_ke, mulai, kuota_juara, diubah), insert (event_id, kuota_juara),
  update (tahap, soal_ke, mulai, kuota_juara, diubah), delete on public.kuis_sesi to authenticated;

-- ---------- Internal ----------
create or replace function public.kuis__acara(p_slug text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from events where slug = p_slug and status <> 'archived'
    and (config->'paket' ? 'kuis-pengantin' or coalesce((config->>'is_sample')::boolean, false))
$$;
create or replace function public.kuis__sesi_hash(p text) returns text
language plpgsql immutable set search_path = public, extensions as $$
begin
  if coalesce(p, '') !~ '^[A-Za-z0-9-]{16,64}$' then raise exception 'Sesi HP tidak valid' using errcode = '22023'; end if;
  return encode(digest(p, 'sha256'), 'hex');
end $$;
-- Soal ke-n menurut urutan (1 = pertama).
create or replace function public.kuis__soal(p_event uuid, p_n int) returns public.kuis_soal
language sql stable security definer set search_path = public as $$
  select * from kuis_soal where event_id = p_event order by urut offset greatest(p_n - 1, 0) limit 1
$$;
-- Papan skor: total per peserta, seri = yang lebih dulu bergabung.
create or replace function public.kuis__papan(p_event uuid, p_n int) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('nama', x.nama, 'skor', x.skor) order by x.skor desc, x.dibuat), '[]') from (
    select p.nama, p.dibuat, coalesce(sum(j.skor), 0)::int as skor from kuis_peserta p
    left join kuis_jawab j on j.peserta_id = p.id
    where p.event_id = p_event group by p.id order by 3 desc, p.dibuat limit p_n) x
$$;
create or replace function public.kuis__kru(p_slug text, p_kunci text) returns uuid
language plpgsql stable security definer set search_path = public, extensions as $$
declare v uuid := kuis__acara(p_slug);
begin
  if v is not null and (is_pemilik() or exists (select 1 from kuis_sesi s where s.event_id = v and s.kunci_hash is not null
       and char_length(coalesce(p_kunci, '')) between 6 and 40 and s.kunci_hash = crypt(lower(btrim(p_kunci)), s.kunci_hash))) then
    return v;
  end if;
  raise exception 'Kode kuis salah' using errcode = '28000';
end $$;
revoke all on function public.kuis__acara(text), public.kuis__sesi_hash(text), public.kuis__soal(uuid, int), public.kuis__papan(uuid, int),
  public.kuis__kru(text, text) from public, anon, authenticated;

-- ---------- Untuk semua (TV, HP tamu, HP kru) ----------
-- Keadaan kuis. p_sesi (opsional, HP tamu) menambah "saya": nama, kode, jawaban soal ini, skor & peringkat.
create or replace function public.kuis_status(p_slug text, p_sesi text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
create or replace function public.kuis_gabung(p_slug text, p_sesi text, p_nama text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.kuis_jawab(p_slug text, p_sesi text, p_soal_ke int, p_pilih int) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.kuis_maju(p_slug text, p_kunci text, p_dari text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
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
create or replace function public.kuis_juara(p_slug text, p_kunci text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v uuid := kuis__kru(p_slug, p_kunci);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('nama', x.nama, 'kode', x.kode, 'skor', x.skor) order by x.skor desc, x.dibuat), '[]') from (
    select p.nama, p.kode, p.dibuat, coalesce(sum(j.skor), 0)::int skor from kuis_peserta p left join kuis_jawab j on j.peserta_id = p.id
    where p.event_id = v group by p.id order by 4 desc, p.dibuat
    limit (select coalesce(max(kuota_juara), 3) from kuis_sesi where event_id = v)) x);
end $$;

-- Mulai ulang dari awal (uji 10 menit sebelum acara, atau ulang di acara): semua jawaban & peserta dihapus, TV kembali ke Digicam.
create or replace function public.kuis_ulang(p_slug text, p_kunci text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v uuid := kuis__kru(p_slug, p_kunci);
begin
  delete from kuis_peserta where event_id = v;                                  -- jawaban ikut terhapus (cascade)
  insert into kuis_sesi(event_id) values (v) on conflict (event_id) do update set tahap = 'tutup', soal_ke = 0, mulai = null, diubah = now();
  return kuis_status(p_slug);
end $$;

-- ---------- Pemilik ----------
-- Buat (atau ganti) kode kuis untuk kru: 8 huruf/angka, hanya tampil sekali.
create or replace function public.kuis_kunci_baru(p_slug text) returns text
language plpgsql volatile security definer set search_path = public, extensions as $$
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

revoke all on function public.kuis_status(text, text), public.kuis_gabung(text, text, text), public.kuis_jawab(text, text, int, int),
  public.kuis_maju(text, text, text), public.kuis_juara(text, text), public.kuis_ulang(text, text), public.kuis_kunci_baru(text) from public;
grant execute on function public.kuis_status(text, text), public.kuis_gabung(text, text, text), public.kuis_jawab(text, text, int, int),
  public.kuis_maju(text, text, text), public.kuis_juara(text, text), public.kuis_ulang(text, text) to anon, authenticated;
grant execute on function public.kuis_kunci_baru(text) to authenticated;
