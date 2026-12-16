-- Calon Klien · Atelier Dua Kenari (gelombang 2 sisi usaha: saran 1–6).
-- Formulir tanya di website → daftar calon klien di dasbor pemilik (tahap: baru → dibalas → penawaran → dp / batal + alasan),
-- sumber klien, lalu "Jadikan acara" membuat acara draf yang siap diberi pesanan & tagihan (produk/pesanan).
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh events, is_pemilik). Aman diulang. Tidak mengubah kolom events/guests.
-- Batalkan: BATAL-calon.sql. Data calon klien hanya untuk pemilik; pengunjung website hanya bisa MENGIRIM lewat tanya_kirim.

create table if not exists public.calon_klien (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (char_length(nama) between 1 and 80),
  wa text not null check (wa ~ '^[0-9]{8,15}$'),
  tanggal_acara date,
  jenis_acara text not null default 'pernikahan' check (jenis_acara in ('pernikahan', 'lamaran', 'ulang_tahun', 'perusahaan', 'lain')),
  jumlah_tamu int check (jumlah_tamu between 1 and 20000),
  lokasi text not null default '' check (char_length(lokasi) <= 120),
  layanan text[] not null default '{}' check (cardinality(layanan) <= 10),
  pesan text not null default '' check (char_length(pesan) <= 500),
  sumber text not null default 'lain' check (sumber in ('instagram', 'tiktok', 'google', 'teman', 'vendor', 'wa', 'lain')),
  tahap text not null default 'baru' check (tahap in ('baru', 'dibalas', 'penawaran', 'dp', 'batal')),
  alasan_batal text check (alasan_batal is null or alasan_batal in ('harga', 'tanggal_penuh', 'pilih_vendor_lain', 'acara_batal', 'tidak_membalas', 'lain')),
  dibalas timestamptz,
  penawaran timestamptz,
  event_id uuid references public.events(id) on delete set null,
  catatan text not null default '' check (char_length(catatan) <= 500),
  dari_website boolean not null default false,
  dibuat timestamptz not null default now()
);
create index if not exists calon_klien_dibuat on public.calon_klien (dibuat desc);

alter table public.calon_klien enable row level security;
revoke all on public.calon_klien from anon;
grant select, insert, update, delete on public.calon_klien to authenticated;
drop policy if exists calon_pemilik on public.calon_klien;
create policy calon_pemilik on public.calon_klien for all to authenticated using (public.is_pemilik()) with check (public.is_pemilik());

-- ---------- Pengunjung website ----------
-- Kirim formulir tanya. p_madu = kolom jebakan (tersembunyi; diisi = robot, diterima diam-diam tanpa disimpan).
-- Batas: nomor WA yang sama sekali per 10 menit; 150 kiriman per hari untuk seluruh website.
create or replace function public.tanya_kirim(p_nama text, p_wa text, p_tanggal date, p_jenis text, p_tamu int, p_lokasi text,
  p_layanan text[], p_pesan text, p_sumber text, p_madu text default '') returns text
language plpgsql volatile security definer set search_path = public as $$
declare v_wa text := regexp_replace(coalesce(p_wa, ''), '[^0-9]', '', 'g'); bersih text;
begin
  if coalesce(p_madu, '') <> '' then return 'ok'; end if;
  if v_wa like '0%' then v_wa := '62' || substr(v_wa, 2); end if;
  if v_wa !~ '^[0-9]{8,15}$' then raise exception 'Nomor WhatsApp belum benar' using errcode = '22023'; end if;
  bersih := left(btrim(regexp_replace(regexp_replace(coalesce(p_nama, ''), '[[:cntrl:]<>]', '', 'g'), '\s+', ' ', 'g')), 80);
  if bersih = '' then raise exception 'Nama belum diisi' using errcode = '22023'; end if;
  if p_tanggal is not null and (p_tanggal < (now() at time zone 'Asia/Makassar')::date or p_tanggal > (now() at time zone 'Asia/Makassar')::date + 1100) then
    raise exception 'Tanggal acara belum benar' using errcode = '22023';
  end if;
  if exists (select 1 from calon_klien where calon_klien.wa = v_wa and dibuat > now() - interval '10 minutes') then return 'ok'; end if; -- kirim dobel
  if (select count(*) from calon_klien where dari_website and dibuat > now() - interval '1 day') >= 150 then
    raise exception 'Formulir sedang ramai. Langsung chat WhatsApp kami saja.' using errcode = 'P0001';
  end if;
  insert into calon_klien(nama, wa, tanggal_acara, jenis_acara, jumlah_tamu, lokasi, layanan, pesan, sumber, dari_website)
  values (bersih, v_wa, p_tanggal,
    case when p_jenis in ('pernikahan', 'lamaran', 'ulang_tahun', 'perusahaan', 'lain') then p_jenis else 'lain' end,
    case when p_tamu between 1 and 20000 then p_tamu end,
    left(btrim(regexp_replace(coalesce(p_lokasi, ''), '[[:cntrl:]<>]', '', 'g')), 120),
    coalesce((select array_agg(distinct x) from unnest(coalesce(p_layanan, '{}')) x where x ~ '^[a-z-]{2,30}$'), '{}')::text[],
    left(btrim(regexp_replace(coalesce(p_pesan, ''), '[[:cntrl:]<>]', ' ', 'g')), 500),
    case when p_sumber in ('instagram', 'tiktok', 'google', 'teman', 'vendor', 'wa', 'lain') then p_sumber else 'lain' end, true);
  return 'ok';
end $$;

-- ---------- Pemilik ----------
-- Jadikan acara: membuat acara DRAF (nama + tanggal dari calon klien), lalu pemilik membuat pesanan & tagihan di tab Uang.
create or replace function public.calon_jadikan(p_calon uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare c calon_klien; dasar text; s text; n int := 1; v uuid;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into c from calon_klien where id = p_calon for update;
  if c.id is null then raise exception 'Calon klien tidak ditemukan' using errcode = 'P0002'; end if;
  if c.event_id is not null then return (select slug from events where id = c.event_id); end if;
  dasar := left(trim(both '-' from regexp_replace(lower(c.nama), '[^a-z0-9]+', '-', 'g')), 40);
  if char_length(dasar) < 3 then dasar := 'acara'; end if;
  dasar := dasar || coalesce('-' || to_char(c.tanggal_acara, 'DDMMYY'), '');
  s := dasar;
  while exists (select 1 from events where slug = s) loop n := n + 1; s := dasar || '-' || n; end loop;
  insert into events(slug, style, status, config)
  values (s, 'jawa', 'draft', jsonb_strip_nulls(jsonb_build_object('names', jsonb_build_array(c.nama),
    'date', case when c.tanggal_acara is not null then to_char(c.tanggal_acara, 'YYYY-MM-DD') || 'T10:00' end,
    'venue', nullif(c.lokasi, ''), 'paket', '{}'::jsonb)))
  returning id into v;
  update calon_klien set event_id = v, tahap = case when tahap in ('baru', 'dibalas') then 'penawaran' else tahap end,
    penawaran = coalesce(penawaran, now()) where id = c.id;
  return s;
end $$;

revoke all on function public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text), public.calon_jadikan(uuid) from public;
grant execute on function public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text) to anon, authenticated;
grant execute on function public.calon_jadikan(uuid) to authenticated;
