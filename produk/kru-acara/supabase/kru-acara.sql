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

-- Gelombang 3 sisi usaha: cek lokasi + lini masa hari H (di brief), laporan selesai kru (momen "tutup"), checklist persiapan pemilik.
alter table public.kru_brief add column if not exists jam_masuk time;                 -- boleh masuk gedung
alter table public.kru_brief add column if not exists jam_mulai time;                 -- acara mulai (alat harus siap)
alter table public.kru_brief add column if not exists jam_bongkar time;               -- mulai bongkar
alter table public.kru_brief add column if not exists colokan text not null default '' check (char_length(colokan) <= 120);
alter table public.kru_brief add column if not exists sinyal text check (sinyal in ('bagus', 'lemah', 'tidak_ada'));
alter table public.kru_brief add column if not exists posisi text not null default '' check (char_length(posisi) <= 200);
alter table public.kru_tugas add column if not exists laporan text check (char_length(laporan) <= 500);
alter table public.kru_tugas add column if not exists alat_ok boolean;
alter table public.kru_tugas add column if not exists laporan_waktu timestamptz;
-- Checklist persiapan per acara (H-30 … H+7), diisi otomatis dari paket yang dibeli; hanya pemilik.
create table if not exists public.persiapan (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  h smallint not null check (h between -60 and 30),                                    -- -7 = H-7, 0 = hari H, 1 = H+1
  judul text not null check (char_length(judul) between 1 and 140),
  layanan text not null default '' check (char_length(layanan) <= 40),
  selesai timestamptz,
  unique (event_id, h, judul)
);

-- ---------- Hak: hanya pemilik membaca/menulis tabel ----------
do $$
declare t text;
begin
  foreach t in array array['kru_brief', 'kru_tugas', 'persiapan'] loop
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
          'sampai', t.sampai, 'sampai_hp', t.sampai_hp, 'jarak', t.jarak,
          'jam_masuk', to_char(b.jam_masuk, 'HH24:MI'), 'jam_mulai', to_char(b.jam_mulai, 'HH24:MI'), 'jam_bongkar', to_char(b.jam_bongkar, 'HH24:MI'),
          'colokan', coalesce(b.colokan, ''), 'sinyal', b.sinyal, 'posisi', coalesce(b.posisi, ''),
          'laporan_waktu', t.laporan_waktu, 'alat_ok', t.alat_ok)) else '{}'::jsonb end as j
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

-- Laporan selesai (momen "tutup" kru): semua alat kembali ke tas? + masalah/alat kurang. Hanya setelah absen sampai, hari H s.d. H+1.
-- Kirim ulang = menimpa laporan sebelumnya (kru boleh melengkapi), waktu laporan pertama tetap.
create or replace function public.kru_lapor(p_kode text, p_tugas uuid, p_alat_ok boolean, p_catatan text default '') returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare k uuid; t kru_tugas; d date;
begin
  k := public.kru__siapa(p_kode);
  t := public.kru__tugas(k, p_tugas);
  d := public.kru__tgl(t.event_id);
  if t.status <> 'diterima' or t.sampai is null or public.kru__hari() not between d and d + 1 then raise exception 'Laporan dibuka setelah kamu absen sampai di hari acara' using errcode = 'P0001'; end if;
  if p_alat_ok is null then raise exception 'Pilih apakah semua alat sudah kembali ke tas' using errcode = '22023'; end if;
  update kru_tugas set alat_ok = p_alat_ok, laporan = nullif(left(btrim(regexp_replace(coalesce(p_catatan, ''), '[[:cntrl:]]', ' ', 'g')), 500), ''),
    laporan_waktu = coalesce(laporan_waktu, now()) where id = t.id returning * into t;
  return jsonb_build_object('laporan_waktu', t.laporan_waktu, 'alat_ok', t.alat_ok);
end $$;

-- Pemilik: isi checklist persiapan dari paket acara (events.config.paket). Item yang sudah ada tidak diduplikasi.
create or replace function public.persiapan_isi(p_event uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare pk jsonb; n int;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select coalesce(config->'paket', '{}') into pk from events where id = p_event;
  if pk is null then raise exception 'Acara tidak ditemukan' using errcode = 'P0002'; end if;
  insert into persiapan(event_id, h, judul, layanan)
  select p_event, x.h, x.judul, x.layanan from (values
    (-30, 'Kirim formulir data klien (mempelai, susunan acara, narahubung)', ''),
    (-14, 'Cek lokasi: colokan, sinyal, posisi meja, jam boleh masuk (isi di brief kru)', ''),
    (-14, 'Kru lengkap dan sudah menerima tugas', ''),
    (-7, 'Pelunasan diterima', ''),
    (-7, 'Konfirmasi H-7 ke klien: jam masuk gedung, susunan acara, narahubung', ''),
    (-3, 'Brief kru lengkap: lini masa, pakaian, tas yang dibawa', ''),
    (-1, 'Uji alat: semua dicas, internet cadangan (MiFi/hotspot) aktif', ''),
    (-1, 'Tas dicek di Cek Barang dan siap dimuat', ''),
    (0, 'Kru absen sampai dan alat terpasang sebelum acara mulai', ''),
    (0, 'Laporan selesai kru masuk, semua alat kembali ke tas', ''),
    (1, 'Alat dicek ulang: rusak/kurang dicatat di Cek Barang', ''),
    (1, 'Honor kru dibayar', ''),
    (3, 'Minta ulasan + testimoni klien', ''),
    (7, 'Batas serah terima: semua hasil sudah dikirim ke klien (Serah Terima)', ''),
    (14, 'Tawarkan lanjutan: cetak album, Piringan, perpanjang simpan', ''),
    (-7, 'Undangan sudah dikirim ke tamu', 'undangan-digital'),
    (-1, 'Tablet buku tamu dicas, tema & daftar tamu dicek', 'buku-tamu-digital'),
    (-1, 'Uji cetak printer + stok kertas/tinta untuk jumlah tamu', 'ipadbooth-acara'),
    (-3, 'Kartu QR meja dicetak, TV slideshow diuji dengan kode acara', 'qr-digicam'),
    (-1, 'Telepon pesan suara dicas, rekam & putar ulang diuji', 'telepon-pesan-suara'),
    (-3, 'Daftar pertanyaan wawancara disetujui klien', 'wawancara-tamu'),
    (-3, 'Soal kuis diisi & ditandai jawabannya, kode kuis dikirim ke kru', 'kuis-pengantin')
  ) as x(h, judul, layanan)
  where x.layanan = '' or pk ? x.layanan
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.kru_saya(text), public.kru_jawab(text, uuid, boolean), public.kru_sampai(text, uuid, double precision, double precision, timestamptz) from public;
revoke all on function public.kru_lapor(text, uuid, boolean, text), public.persiapan_isi(uuid) from public;
grant execute on function public.kru_lapor(text, uuid, boolean, text) to anon, authenticated;
grant execute on function public.persiapan_isi(uuid) to authenticated;
grant execute on function public.kru_saya(text), public.kru_jawab(text, uuid, boolean), public.kru_sampai(text, uuid, double precision, double precision, timestamptz) to anon, authenticated;
