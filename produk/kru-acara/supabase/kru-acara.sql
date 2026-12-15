-- Kru Acara · Atelier Dua Kenari
-- Pemilik menugaskan orang (tenaga lepas / karyawan Koi) ke satu acara; orangnya menerima/menolak dari HP, membaca brief, absen di lokasi.
-- Jalankan SETELAH produk/cek-barang/supabase/cek-barang.sql (butuh events, is_pemilik, cb_kru, cb__kru, cb_tas).
-- Aman diulang. Tidak mengubah events/guests. Batalkan: BATAL-kru-acara.sql.
-- Kru TIDAK punya akun: memakai kode kru Cek Barang (cb_kru). Kru tidak menyentuh tabel; hanya lewat fungsi kru_* di bawah.
-- Batas waktu (brief terbuka H-1 s.d. H+1 WITA) dijaga di sini, bukan di HP.

-- ---------- Tabel ----------
alter table public.cb_kru add column if not exists asal text not null default 'lepas' check (asal in ('lepas', 'koi'));
alter table public.cb_kru add column if not exists wa text check (wa is null or wa ~ '^[0-9]{8,15}$');
grant select (asal, wa), update (asal, wa) on public.cb_kru to authenticated;   -- pemilik (RLS cb_pemilik); kode_hash tetap tertutup

create table if not exists public.kru_brief (
  event_id uuid primary key references public.events(id) on delete cascade,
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
create table if not exists public.kru_tugas (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  kru_id uuid not null references public.cb_kru(id),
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
create index if not exists kru_tugas_kru on public.kru_tugas (kru_id);
create index if not exists kru_tugas_acara on public.kru_tugas (event_id);

-- ---------- Hak: hanya pemilik membaca/menulis tabel ----------
do $$
declare t text;
begin
  foreach t in array array['kru_brief', 'kru_tugas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists kru_pemilik on public.%I', t);
    execute format('create policy kru_pemilik on public.%I for all to authenticated using (public.is_pemilik()) with check (public.is_pemilik())', t);
  end loop;
end $$;

-- ---------- Internal ----------
create or replace function public.kru__tgl(p_event uuid) returns date
language sql stable security definer set search_path = public as $$
  select case when e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}' then left(e.config->>'date', 10)::date end
  from events e where e.id = p_event and e.status <> 'archived'
$$;
create or replace function public.kru__hari() returns date
language sql stable as $$ select (now() at time zone 'Asia/Makassar')::date $$;
-- Kru pemanggil; kode salah/dicabut = error yang sama, tanpa membedakan sebabnya.
create or replace function public.kru__siapa(p_kode text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v uuid;
begin
  v := public.cb__kru(p_kode);
  if v is null then raise exception 'Kode kru salah atau sudah dicabut' using errcode = '28000'; end if;
  return v;
end $$;
-- Tugas milik kru ini saja; selain itu "tidak ditemukan" (tidak membedakan tugas orang lain dari yang tidak ada).
create or replace function public.kru__tugas(p_kru uuid, p_tugas uuid) returns public.kru_tugas
language plpgsql stable security definer set search_path = public as $$
declare t kru_tugas;
begin
  select * into t from kru_tugas where id = p_tugas and kru_id = p_kru;
  if t.id is null or public.kru__tgl(t.event_id) is null then raise exception 'Tugas tidak ditemukan' using errcode = 'P0002'; end if;
  return t;
end $$;
revoke all on function public.kru__tgl(uuid), public.kru__siapa(text), public.kru__tugas(uuid, uuid) from public, anon, authenticated;

-- ---------- Untuk kru (kode) ----------
-- Tawaran + brief (hanya dalam jendela H-1..H+1 dan sudah diterima) + riwayat honor singkat.
create or replace function public.kru_saya(p_kode text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k uuid; h date := public.kru__hari();
begin
  k := public.kru__siapa(p_kode);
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
          'sampai', t.sampai, 'sampai_hp', t.sampai_hp, 'jarak', t.jarak)) else '{}'::jsonb end as j
      from kru_tugas t
      join events e on e.id = t.event_id and e.status <> 'archived'
      cross join lateral (select public.kru__tgl(t.event_id) as tgl) d
      left join kru_brief b on b.event_id = t.event_id
      where t.kru_id = k and t.status in ('ditawarkan', 'diterima') and d.tgl >= h - 1) x),
    'riwayat', (select coalesce(jsonb_agg(jsonb_build_object('tanggal', r.tgl, 'peran', r.peran, 'honor', r.honor, 'dibayar', r.dibayar is not null) order by r.tgl desc), '[]') from (
      select public.kru__tgl(t.event_id) as tgl, t.peran, t.honor, t.dibayar from kru_tugas t
      where t.kru_id = k and t.status = 'diterima' and public.kru__tgl(t.event_id) < h - 1
      order by 1 desc limit 10) r));
end $$;

-- Terima/tolak. Jawaban pertama boleh sampai hari acara; mengubah jawaban hanya sampai H-2.
create or replace function public.kru_jawab(p_kode text, p_tugas uuid, p_terima boolean) returns text
language plpgsql volatile security definer set search_path = public as $$
declare k uuid; t kru_tugas; d date; v text;
begin
  k := public.kru__siapa(p_kode);
  t := public.kru__tugas(k, p_tugas);
  d := public.kru__tgl(t.event_id);
  if p_terima is null or t.status = 'batal' then raise exception 'Tugas tidak ditemukan' using errcode = 'P0002'; end if;
  v := case when p_terima then 'diterima' else 'ditolak' end;
  if t.status = v then return v; end if;                                       -- kirim ulang = hasil sama
  if public.kru__hari() > d or (t.status <> 'ditawarkan' and public.kru__hari() > d - 2) then
    raise exception 'Jawaban sudah tidak bisa diubah. Hubungi penanggung jawab.' using errcode = 'P0001';
  end if;
  update kru_tugas set status = v, dijawab = now() where id = t.id;
  return v;
end $$;

-- "Saya sudah sampai": hanya tugas diterima, dalam jendela acara, sekali saja (kirim ulang = hasil pertama).
-- Jarak dihitung di sini dari titik lokasi acara; koordinat HP tidak disimpan.
create or replace function public.kru_sampai(p_kode text, p_tugas uuid, p_lat double precision default null, p_lng double precision default null, p_waktu timestamptz default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare k uuid; t kru_tugas; d date; b kru_brief; j int;
begin
  k := public.kru__siapa(p_kode);
  t := public.kru__tugas(k, p_tugas);
  d := public.kru__tgl(t.event_id);
  if t.status <> 'diterima' or public.kru__hari() not between d - 1 and d + 1 then raise exception 'Tugas tidak ditemukan' using errcode = 'P0002'; end if;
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

revoke all on function public.kru_saya(text), public.kru_jawab(text, uuid, boolean), public.kru_sampai(text, uuid, double precision, double precision, timestamptz) from public;
grant execute on function public.kru_saya(text), public.kru_jawab(text, uuid, boolean), public.kru_sampai(text, uuid, double precision, double precision, timestamptz) to anon, authenticated;
