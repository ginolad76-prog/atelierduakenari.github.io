-- Panduan kru · Atelier Dua Kenari. Isi panduan HANYA di database (repo ini publik): jangan menulis isinya di sini.
-- Jalankan SETELAH kru-acara.sql (butuh is_pemilik, cb_kru, cb__siapa). Aman diulang. Batalkan: BATAL-panduan.sql.
-- Kru membuka dengan kode kru: satu langkah per panggilan, dibatasi per jam. Tabel tertutup untuk semua, hanya lewat fungsi panduan_*.
create table if not exists public.panduan_setelan (
  id int primary key default 1 check (id = 1),
  nyala boolean not null default false,
  batas_jam int not null default 60 check (batas_jam between 10 and 300)
);
insert into public.panduan_setelan (id) values (1) on conflict do nothing;
create table if not exists public.panduan_topik (
  hal text primary key check (hal ~ '^[a-z0-9-]{2,40}$'),
  judul text not null check (char_length(judul) between 1 and 60),
  urut int not null default 0,
  versi int not null default 1,          -- versi isi yang dibaca kru
  versi_lama int,                        -- tujuan tombol Kembalikan
  catatan text not null default '' check (char_length(catatan) <= 300),
  catatan_lama text
);
create table if not exists public.panduan_langkah (
  hal text not null references public.panduan_topik(hal) on delete cascade,
  versi int not null,
  langkah int not null check (langkah between 1 and 20),
  gagal boolean not null default false,  -- bagian "Kalau gagal"
  kalimat text not null check (char_length(kalimat) between 1 and 120),
  rinci text not null default '' check (char_length(rinci) <= 240),
  gambar text not null check (gambar ~ '^data:image/(webp|png|jpeg|svg\+xml);base64,'),
  primary key (hal, versi, langkah)
);
create table if not exists public.panduan_baca (
  id uuid primary key default gen_random_uuid(),
  kru_id uuid not null references public.cb_kru(id) on delete cascade,
  hal text not null,
  langkah int not null,
  pada timestamptz not null default now()
);
create index if not exists panduan_baca_kru on public.panduan_baca (kru_id, pada);
do $$
declare t text;
begin
  foreach t in array array['panduan_setelan', 'panduan_topik', 'panduan_langkah', 'panduan_baca'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- ---------- Untuk kru (kode) ----------
-- p_hal kosong = daftar topik; p_langkah 0 = keterangan topik; 1.. = satu langkah. Pemilik yang masuk melihat walau sakelarnya mati.
create or replace function public.panduan_buka(p_kode text default null, p_hal text default null, p_langkah int default 0) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare s record; a panduan_setelan; t panduan_topik; l panduan_langkah;
begin
  s := public.cb__siapa(p_kode);
  select * into a from panduan_setelan where id = 1;
  if s.kru is not null and not coalesce(a.nyala, false) then raise exception 'Panduan sedang ditutup'; end if;
  if p_hal is null then
    return jsonb_build_object('nama', s.nama, 'topik', (select coalesce(jsonb_agg(jsonb_build_object('hal', x.hal, 'judul', x.judul) order by x.urut, x.hal), '[]')
      from panduan_topik x where exists (select 1 from panduan_langkah g where g.hal = x.hal and g.versi = x.versi)));
  end if;
  select * into t from panduan_topik where hal = p_hal;
  if t.hal is null then raise exception 'Panduan tidak ditemukan' using errcode = 'P0002'; end if;
  if coalesce(p_langkah, 0) = 0 then
    return jsonb_build_object('nama', s.nama, 'hal', t.hal, 'judul', t.judul, 'catatan', t.catatan,
      'langkah', (select coalesce(jsonb_agg(g.gagal order by g.langkah), '[]') from panduan_langkah g where g.hal = t.hal and g.versi = t.versi));
  end if;
  select * into l from panduan_langkah where hal = t.hal and versi = t.versi and langkah = p_langkah;
  if l.hal is null then raise exception 'Panduan tidak ditemukan' using errcode = 'P0002'; end if;
  if s.kru is not null then
    perform pg_advisory_xact_lock(hashtextextended('panduan' || s.kru::text, 0)); -- ketukan serentak tidak melewati batas
    if not exists (select 1 from panduan_baca b where b.kru_id = s.kru and b.hal = l.hal and b.langkah = l.langkah and b.pada > now() - interval '1 hour') then
      if (select count(*) from panduan_baca b where b.kru_id = s.kru and b.pada > now() - interval '1 hour') >= a.batas_jam then
        raise exception 'Terlalu banyak dibuka. Coba sebentar lagi.'; end if;
      insert into panduan_baca (kru_id, hal, langkah) values (s.kru, l.hal, l.langkah);
    end if;
  end if;
  return jsonb_build_object('nama', s.nama, 'jam', to_char(now() at time zone 'Asia/Makassar', 'DD/MM HH24.MI'),
    'kalimat', l.kalimat, 'rinci', l.rinci, 'gambar', l.gambar, 'gagal', l.gagal);
end $$;

-- ---------- Untuk pemilik ----------
create or replace function public.panduan_lihat() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  return jsonb_build_object('nyala', (select nyala from panduan_setelan where id = 1),
    'topik', (select coalesce(jsonb_agg(jsonb_build_object('hal', t.hal, 'judul', t.judul, 'catatan', t.catatan, 'catatan_lama', t.catatan_lama,
        'versi', t.versi, 'versi_lama', t.versi_lama) order by t.urut, t.hal), '[]') from panduan_topik t),
    'baca', (select coalesce(jsonb_agg(jsonb_build_object('nama', x.nama, 'topik', x.topik, 'terakhir', x.terakhir) order by x.terakhir desc), '[]') from (
        select k.nama, jsonb_agg(distinct coalesce(t.judul, b.hal)) as topik, max(b.pada) as terakhir
        from panduan_baca b join cb_kru k on k.id = b.kru_id left join panduan_topik t on t.hal = b.hal
        where b.pada > now() - interval '7 days' group by k.id, k.nama) x));
end $$;
create or replace function public.panduan_sakelar(p_nyala boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  if p_nyala is null then raise exception 'Pilih nyala atau mati'; end if;
  update panduan_setelan set nyala = p_nyala where id = 1;
end $$;
create or replace function public.panduan_catat(p_hal text, p_teks text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v text := btrim(coalesce(p_teks, ''));
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  if char_length(v) > 300 then raise exception 'Catatan paling panjang 300 huruf'; end if;
  update panduan_topik set catatan_lama = catatan, catatan = v where hal = p_hal and catatan <> v;
  if not found and not exists (select 1 from panduan_topik where hal = p_hal) then raise exception 'Panduan tidak ditemukan' using errcode = 'P0002'; end if;
end $$;
-- Menukar yang dipakai dengan yang sebelumnya, jadi Kembalikan bisa dibatalkan dengan menekannya sekali lagi.
create or replace function public.panduan_kembalikan(p_hal text, p_apa text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  if p_apa = 'catatan' then update panduan_topik set catatan = catatan_lama, catatan_lama = catatan where hal = p_hal and catatan_lama is not null;
  elsif p_apa = 'isi' then update panduan_topik set versi = versi_lama, versi_lama = versi where hal = p_hal and versi_lama is not null;
  else raise exception 'Pilih catatan atau isi'; end if;
  if not found then raise exception 'Belum ada versi sebelumnya'; end if;
end $$;
revoke all on function public.panduan_buka(text, text, int), public.panduan_lihat(), public.panduan_sakelar(boolean), public.panduan_catat(text, text), public.panduan_kembalikan(text, text) from public, anon, authenticated;
grant execute on function public.panduan_buka(text, text, int) to anon, authenticated;
grant execute on function public.panduan_lihat(), public.panduan_sakelar(boolean), public.panduan_catat(text, text), public.panduan_kembalikan(text, text) to authenticated;
