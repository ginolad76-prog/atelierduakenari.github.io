-- Cek Barang Rutin · Atelier Dua Kenari · tahap 2 (pemilik mandiri): riwayat + Kembalikan, urutan, satuan, sakelar.
-- Jalankan SETELAH cek-barang.sql; ulangi berkas ini bila cek-barang.sql dijalankan lagi (cb_data ditimpa). Aman diulang. Batalkan: BATAL-cek-barang-2.sql.
-- Bentuk riwayat mengikuti "riwayat" di dasbor Kenari (produk/pemilik/supabase/staf.sql): hanya bertambah, Kembalikan ikut tercatat.
-- Kecuali cb_data, berkas ini harus SAMA di Koi dan Kenari; bedanya hanya pemeriksa pemilik dan nama pengubah.
-- Riwayat, Kembalikan, urutan, dan sakelar hanya untuk pemilik (public.is_pemilik()); admin ditolak.

alter table public.cb_barang add column if not exists satuan text not null default '';
alter table public.cb_barang drop constraint if exists cb_barang_satuan_check;
alter table public.cb_barang add constraint cb_barang_satuan_check check (char_length(satuan) <= 12);

-- Sakelar Cek Barang, selalu satu baris. Mati = HP kru menampilkan pesan. cb_kirim tetap menerima cek yang sudah terlanjur diisi.
create table if not exists public.cb_setelan (
  id uuid primary key default '00000000-0000-4000-8000-000000000001' check (id = '00000000-0000-4000-8000-000000000001'),
  nyala boolean not null default true,
  pesan text not null default 'Cek Barang sedang tidak dipakai.' check (char_length(pesan) <= 120)
);
insert into public.cb_setelan default values on conflict do nothing;
alter table public.cb_setelan enable row level security;
revoke all on public.cb_setelan from public, anon, authenticated;
grant select on public.cb_setelan to authenticated;
drop policy if exists cb_pemilik on public.cb_setelan;
create policy cb_pemilik on public.cb_setelan for select to authenticated using (public.is_pemilik());
create or replace function public.cb_setelan_simpan(p_nyala boolean, p_pesan text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  if p_nyala is null or p_pesan is null or char_length(p_pesan) > 120 then raise exception 'Tulisan untuk kru paling panjang 120 huruf'; end if;
  update cb_setelan set nyala = p_nyala, pesan = trim(p_pesan);
end $$;

create table if not exists public.cb_riwayat (
  id bigint generated always as identity primary key,
  jenis text not null check (jenis in ('tas', 'barang', 'jadwal', 'setelan')),
  baris uuid not null,
  sebelum jsonb,                       -- hanya bagian yang berubah; kosong = baru ditambahkan
  sesudah jsonb,
  dikembalikan_dari bigint references public.cb_riwayat(id),
  oleh uuid,
  dibuat timestamptz not null default now()
);
alter table public.cb_riwayat enable row level security;  -- tanpa policy: hanya lewat fungsi di bawah
revoke all on public.cb_riwayat from public, anon, authenticated;

-- Urutan tidak dicatat: tinggal digeser lagi, dan satu geseran mengubah banyak baris.
create or replace function public.cb__riwayat() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_baru jsonb := to_jsonb(new) - '{id,urut,dibuat}'::text[]; v_lama jsonb; v_a jsonb; v_b jsonb;
begin
  if tg_op = 'UPDATE' then
    v_lama := to_jsonb(old) - '{id,urut,dibuat}'::text[];
    select jsonb_object_agg(k, v_lama -> k), jsonb_object_agg(k, v_baru -> k) into v_a, v_b
      from jsonb_object_keys(v_baru) k where v_lama -> k is distinct from v_baru -> k;
    if v_a is null then return new; end if;
  else
    v_b := v_baru;
  end if;
  insert into cb_riwayat (jenis, baris, sebelum, sesudah, dikembalikan_dari, oleh)
  values (substr(tg_table_name, 4), new.id, v_a, v_b, nullif(current_setting('cb.kembali', true), '')::bigint, auth.uid());
  return new;
end $$;
drop trigger if exists cb_riwayat on public.cb_tas;
create trigger cb_riwayat after insert or update on public.cb_tas for each row execute function public.cb__riwayat();
drop trigger if exists cb_riwayat on public.cb_barang;
create trigger cb_riwayat after insert or update on public.cb_barang for each row execute function public.cb__riwayat();
drop trigger if exists cb_riwayat on public.cb_jadwal;
create trigger cb_riwayat after insert or update on public.cb_jadwal for each row execute function public.cb__riwayat();
drop trigger if exists cb_riwayat on public.cb_setelan;
create trigger cb_riwayat after update on public.cb_setelan for each row execute function public.cb__riwayat();

-- 200 ubahan terakhir. Bentuk jawaban sama di semua layar riwayat: {id, pada, oleh, dikembalikan_dari, perubahan:[{kunci, nama, sebelum, sesudah}]},
-- null = belum ada. Tambahan di sini: judul, jenis, tas, dan "sekarang" (isi saat ini, supaya layar bisa memperingatkan sebelum menimpa).
create or replace function public.cb__riwayat_nilai(p_kunci text, p_isi jsonb) returns jsonb
language sql stable security definer set search_path = public as $$
  select nullif(case when p_kunci = 'tas_id' then to_jsonb((select nama from cb_tas where id = (p_isi->>'tas_id')::uuid)) else p_isi -> p_kunci end, 'null'::jsonb)
$$;
create or replace function public.cb_riwayat_daftar() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'jenis', r.jenis, 'pada', r.dibuat, 'oleh', 'Pemilik', 'dikembalikan_dari', r.dikembalikan_dari,
      'judul', coalesce(k.isi->>'nama', 'Cek Barang'), 'tas', case when r.jenis = 'barang' then cb__riwayat_nilai('tas_id', k.isi) end,
      'perubahan', case when r.sebelum is null then jsonb_build_array(jsonb_build_object('kunci', 'nama', 'nama', 'Nama', 'sebelum', null, 'sesudah', r.sesudah->'nama',
          'sekarang', case when coalesce((k.isi->>'arsip')::boolean, not (k.isi->>'aktif')::boolean) then null else k.isi->'nama' end))
        else (select jsonb_agg(jsonb_build_object('kunci', u.kunci, 'nama', coalesce(n.nama, u.kunci), 'sebelum', cb__riwayat_nilai(u.kunci, r.sebelum),
            'sesudah', cb__riwayat_nilai(u.kunci, r.sesudah), 'sekarang', cb__riwayat_nilai(u.kunci, k.isi)) order by n.no)
          from jsonb_object_keys(r.sebelum) u(kunci) left join (values (1, 'nama', 'Nama'), (2, 'tas_id', 'Tas'), (3, 'jumlah', 'Jumlah'), (4, 'satuan', 'Satuan'),
            (5, 'catatan', 'Catatan'), (6, 'tempat', 'Disimpan di'), (7, 'foto_patokan', 'Foto patokan'), (8, 'harian', 'Wajib setiap hari'), (9, 'aktif', 'Dipakai'),
            (10, 'arsip', 'Diarsipkan'), (11, 'nyala', 'Cek Barang dipakai'), (12, 'pesan', 'Tulisan untuk kru')) n(no, kunci, nama) on n.kunci = u.kunci) end)
      order by r.id desc), '[]')
    from (select * from cb_riwayat order by id desc limit 200) r
    cross join lateral (select coalesce((select to_jsonb(b) from cb_barang b where b.id = r.baris), (select to_jsonb(t) from cb_tas t where t.id = r.baris),
      (select to_jsonb(j) from cb_jadwal j where j.id = r.baris), (select to_jsonb(s) from cb_setelan s where s.id = r.baris)) isi) k);
end $$;

-- Mengembalikan HANYA bagian yang berubah saat itu; ubahan lain sesudahnya tetap. Batal menambah = diarsipkan / tidak dipakai.
create or replace function public.cb_riwayat_kembalikan(p_id bigint) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r cb_riwayat; v jsonb;
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  select * into r from cb_riwayat where id = p_id;
  if r.id is null then raise exception 'Ubahan tidak ditemukan'; end if;
  perform set_config('cb.kembali', r.id::text, true);
  if r.jenis = 'barang' then
    if exists (select 1 from cb_tas where id = (r.sebelum->>'tas_id')::uuid and arsip) then raise exception 'Tas asalnya diarsipkan. Kembalikan tasnya dulu.'; end if;
    select to_jsonb(b) || coalesce(r.sebelum, '{"arsip":true}') into v from cb_barang b where b.id = r.baris for update;
    update cb_barang b set tas_id = x.tas_id, nama = x.nama, jumlah = x.jumlah, satuan = x.satuan, catatan = x.catatan, arsip = x.arsip
      from jsonb_populate_record(null::cb_barang, v) x where b.id = r.baris;
  elsif r.jenis = 'tas' then
    select to_jsonb(t) || coalesce(r.sebelum, '{"arsip":true}') into v from cb_tas t where t.id = r.baris for update;
    update cb_tas t set nama = x.nama, tempat = x.tempat, foto_patokan = x.foto_patokan, arsip = x.arsip
      from jsonb_populate_record(null::cb_tas, v) x where t.id = r.baris;
  elsif r.jenis = 'setelan' then
    select to_jsonb(s) || r.sebelum into v from cb_setelan s where s.id = r.baris for update;
    update cb_setelan s set nyala = x.nyala, pesan = x.pesan from jsonb_populate_record(null::cb_setelan, v) x where s.id = r.baris;
  else
    select to_jsonb(j) || coalesce(r.sebelum, '{"aktif":false}') into v from cb_jadwal j where j.id = r.baris for update;
    update cb_jadwal j set nama = x.nama, harian = x.harian, aktif = x.aktif
      from jsonb_populate_record(null::cb_jadwal, v) x where j.id = r.baris;
  end if;
  perform set_config('cb.kembali', '', true);
end $$;

-- Satu geseran = satu panggilan: urutan semua baris disimpan bersama, tidak pernah setengah jadi.
create or replace function public.cb_urutkan(p_jenis text, p_ids uuid[]) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Khusus pemilik'; end if;
  if cardinality(p_ids) > 300 then raise exception 'Daftar terlalu panjang'; end if;
  if p_jenis = 'tas' then update cb_tas t set urut = u.n from unnest(p_ids) with ordinality u(id, n) where t.id = u.id;
  elsif p_jenis = 'barang' then update cb_barang b set urut = u.n from unnest(p_ids) with ordinality u(id, n) where b.id = u.id;
  elsif p_jenis = 'jadwal' then update cb_jadwal j set urut = u.n from unnest(p_ids) with ordinality u(id, n) where j.id = u.id;
  else raise exception 'Daftar ini tidak bisa diurutkan'; end if;
end $$;

-- cb_data yang sama dengan cek-barang.sql, ditambah satuan barang untuk HP kru.
create or replace function public.cb_data(p_kode text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  s := public.cb__siapa(p_kode);
  return jsonb_build_object(
    'nama', s.nama, 'sekarang', now(), 'tutup', (select pesan from cb_setelan where not nyala),
    'jadwal', (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'nama', j.nama) order by j.urut, j.nama), '[]') from cb_jadwal j where j.aktif),
    'tas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nama', t.nama, 'tempat', t.tempat,
              'terakhir', (select max(c.waktu) from cb_cek c where c.tas_id = t.id),
              'barang', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nama', b.nama, 'jumlah', b.jumlah, 'satuan', b.satuan, 'catatan', b.catatan) order by b.urut, b.nama), '[]')
                           from cb_barang b where b.tas_id = t.id and not b.arsip)) order by t.urut, t.nama), '[]')
            from cb_tas t where not t.arsip),
    'acara', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id,
                'nama', coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug),
                'tanggal', e.config->>'date') order by e.config->>'date'), '[]')
              from events e
              where e.status <> 'archived' and e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}'
                and (left(e.config->>'date', 10))::date between (now() at time zone 'Asia/Makassar')::date - 2 and (now() at time zone 'Asia/Makassar')::date + 7));
end $$;

revoke all on function public.cb__riwayat(), public.cb__riwayat_nilai(text, jsonb), public.cb_setelan_simpan(boolean, text), public.cb_riwayat_daftar(), public.cb_riwayat_kembalikan(bigint), public.cb_urutkan(text, uuid[]), public.cb_data(text) from public, anon, authenticated;
grant execute on function public.cb_setelan_simpan(boolean, text), public.cb_riwayat_daftar(), public.cb_riwayat_kembalikan(bigint), public.cb_urutkan(text, uuid[]) to authenticated;
grant execute on function public.cb_data(text) to anon, authenticated;
