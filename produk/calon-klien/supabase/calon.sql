-- Calon Klien · Atelier Dua Kenari (gelombang 2 sisi usaha: saran 1–6).
-- Formulir tanya di website → daftar calon klien di dasbor pemilik (tahap: baru → dibalas → penawaran → dp / batal + alasan),
-- sumber klien, lalu "Jadikan acara" membuat acara draf yang siap diberi pesanan & tagihan (produk/pesanan).
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql dan produk/pesanan/supabase/pesanan.sql (butuh events, is_pemilik, pesanan, uang_aturan). Aman diulang. Tidak mengubah kolom events/guests.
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

-- ---------- Ajak teman (saran 39) ----------
-- Tiap klien yang acaranya selesai mendapat kode (mis. RINA-4821) di WA tawaran lanjutan H+14. Calon klien baru mengisi kode itu
-- di formulir tanya; di dasbor tercatat dia datang dari acara siapa. Hadiah dicatat terpisah setelah pemilik menentukan hadiahnya.
create table if not exists public.ajak_kode (
  event_id uuid primary key references public.events(id) on delete cascade,
  kode text not null unique check (kode ~ '^[A-Z]{2,8}-[0-9]{4}$'),
  dibuat timestamptz not null default now()
);
alter table public.ajak_kode enable row level security;
revoke all on public.ajak_kode from anon;
revoke insert, update, delete on public.ajak_kode from authenticated;            -- kode hanya dibuat lewat ajak_kode_buat
grant select on public.ajak_kode to authenticated;
drop policy if exists ajak_pemilik on public.ajak_kode;
create policy ajak_pemilik on public.ajak_kode for select to authenticated using (public.is_pemilik());
alter table public.calon_klien add column if not exists ajak_kode text check (ajak_kode is null or char_length(ajak_kode) <= 20);
alter table public.calon_klien add column if not exists ajak_event uuid references public.events(id) on delete set null;

-- ---------- Pengunjung website ----------
-- Kirim formulir tanya. p_madu = kolom jebakan (tersembunyi; diisi = robot, diterima diam-diam tanpa disimpan).
-- Batas: nomor WA yang sama sekali per 10 menit; 150 kiriman per hari untuk seluruh website.
-- p_kode = kode ajak teman (boleh kosong). Kode yang tidak dikenal tetap disimpan apa adanya, tanpa memberi tahu pengirim
-- apakah kodenya benar (supaya kode orang lain tidak bisa ditebak-tebak).
drop function if exists public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text);
create or replace function public.tanya_kirim(p_nama text, p_wa text, p_tanggal date, p_jenis text, p_tamu int, p_lokasi text,
  p_layanan text[], p_pesan text, p_sumber text, p_madu text default '', p_kode text default '') returns text
language plpgsql volatile security definer set search_path = public as $$
declare v_wa text := regexp_replace(coalesce(p_wa, ''), '[^0-9]', '', 'g'); bersih text;
  v_kode text := nullif(left(upper(regexp_replace(coalesce(p_kode, ''), '[^A-Za-z0-9-]', '', 'g')), 20), '');
  v_ajak uuid := (select event_id from ajak_kode where kode = v_kode);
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
  insert into calon_klien(nama, wa, tanggal_acara, jenis_acara, jumlah_tamu, lokasi, layanan, pesan, sumber, dari_website, ajak_kode, ajak_event)
  values (bersih, v_wa, p_tanggal,
    case when p_jenis in ('pernikahan', 'lamaran', 'ulang_tahun', 'perusahaan', 'lain') then p_jenis else 'lain' end,
    case when p_tamu between 1 and 20000 then p_tamu end,
    left(btrim(regexp_replace(coalesce(p_lokasi, ''), '[[:cntrl:]<>]', '', 'g')), 120),
    coalesce((select array_agg(distinct x) from unnest(coalesce(p_layanan, '{}')) x where x ~ '^[a-z-]{2,30}$'), '{}')::text[],
    left(btrim(regexp_replace(coalesce(p_pesan, ''), '[[:cntrl:]<>]', ' ', 'g')), 500),
    case when v_ajak is not null then 'teman' when p_sumber in ('instagram', 'tiktok', 'google', 'teman', 'vendor', 'wa', 'lain') then p_sumber else 'lain' end,
    true, v_kode, v_ajak);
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
  values (s, 'gebyok-asri', 'draft', jsonb_strip_nulls(jsonb_build_object('names', jsonb_build_array(c.nama),
    'date', case when c.tanggal_acara is not null then to_char(c.tanggal_acara, 'YYYY-MM-DD') || 'T10:00' end,
    'venue', nullif(c.lokasi, ''), 'paket', '{}'::jsonb)))
  returning id into v;
  update calon_klien set event_id = v, tahap = case when tahap in ('baru', 'dibalas') then 'penawaran' else tahap end,
    penawaran = coalesce(penawaran, now()) where id = c.id;
  return s;
end $$;

-- Pemilik: kode ajak teman untuk satu acara (dibuat sekali, dipakai ulang). Awalan dari nama pertama mempelai.
create or replace function public.ajak_kode_buat(p_event uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare k text; dasar text;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select kode into k from ajak_kode where event_id = p_event;
  if k is not null then return k; end if;
  select left(upper(regexp_replace(translate(coalesce(config->'names'->>0, ''), 'ÀÁÂÃÄÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜàáâãäèéêëìíîïòóôõöùúûü', 'AAAAAEEEEIIIIOOOOOUUUUaaaaaeeeeiiiiooooouuuu'), '[^A-Za-z]', '', 'g')), 8)
    into dasar from events where id = p_event;
  if dasar is null then raise exception 'Acara tidak ditemukan' using errcode = 'P0002'; end if;
  if char_length(dasar) < 2 then dasar := 'KENARI'; end if;
  loop
    k := dasar || '-' || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when not exists (select 1 from ajak_kode where kode = k);
  end loop;
  insert into ajak_kode(event_id, kode) values (p_event, k);
  return k;
end $$;

revoke all on function public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text, text), public.calon_jadikan(uuid), public.ajak_kode_buat(uuid) from public;
grant execute on function public.tanya_kirim(text, text, date, text, int, text, text[], text, text, text, text) to anon, authenticated;
grant execute on function public.ajak_kode_buat(uuid) to authenticated;
grant execute on function public.calon_jadikan(uuid) to authenticated;

-- ---------- Hadiah ajak teman (pemilik 16 Des: teman diskon 10%, pengajak voucher 30% untuk booking berikutnya, tanpa batas rupiah) ----------
-- Diskon teman dipotong saat pesanan dibuat (ajak_pesanan_buat). Voucher pengajak TERBIT OTOMATIS saat DP teman masuk (pesanan
-- teman jadi terkunci/lunas), berlaku ajak_voucher_hari, sekali pakai, boleh dipakai keluarga. Biaya promo = kolom nilai.
alter table public.uang_aturan add column if not exists ajak_teman_persen smallint not null default 10 check (ajak_teman_persen between 0 and 100);
alter table public.uang_aturan add column if not exists ajak_voucher_persen smallint not null default 30 check (ajak_voucher_persen between 0 and 100);
alter table public.uang_aturan add column if not exists ajak_voucher_hari smallint not null default 365 check (ajak_voucher_hari between 30 and 1100);
create table if not exists public.ajak_hadiah (
  id uuid primary key default gen_random_uuid(),
  jenis text not null check (jenis in ('diskon_teman', 'voucher')),
  kode text unique check (kode is null or kode ~ '^VC-[A-Z0-9]{6}$'),               -- hanya voucher
  calon_id uuid references public.calon_klien(id) on delete set null,            -- teman yang memesan
  pengajak_event uuid references public.events(id) on delete set null,
  untuk_event uuid references public.events(id) on delete set null,              -- acara yang memakai diskon/voucher
  persen smallint not null check (persen between 0 and 100),
  nilai bigint not null default 0 check (nilai >= 0),                             -- rupiah yang dipotong (biaya promo)
  berlaku_sampai date,
  dipakai timestamptz,
  dikirim timestamptz,                                                            -- voucher sudah dikirim ke pengajak (WA)
  dibuat timestamptz not null default now()
);
create unique index if not exists ajak_hadiah_voucher_per_calon on public.ajak_hadiah (calon_id) where jenis = 'voucher';
create unique index if not exists ajak_hadiah_diskon_per_acara on public.ajak_hadiah (untuk_event) where jenis = 'diskon_teman';
alter table public.ajak_hadiah enable row level security;
revoke all on public.ajak_hadiah from anon, authenticated;
grant select, update (dikirim) on public.ajak_hadiah to authenticated;
drop policy if exists ajak_hadiah_pemilik on public.ajak_hadiah;
create policy ajak_hadiah_pemilik on public.ajak_hadiah for all to authenticated using (public.is_pemilik()) with check (public.is_pemilik());

-- Voucher terbit saat pesanan teman pertama kali terkunci/lunas (DP cocok). Sekali per teman; batal setelahnya tidak menarik voucher.
create or replace function public.ajak__voucher() returns trigger
language plpgsql security definer set search_path = public as $$
declare c calon_klien; a uang_aturan; k text;
begin
  if new.status not in ('terkunci', 'lunas') or (tg_op = 'UPDATE' and old.status in ('terkunci', 'lunas')) then return new; end if;
  select * into c from calon_klien where event_id = new.event_id and ajak_event is not null and ajak_event <> new.event_id limit 1;
  if c.id is null or exists (select 1 from ajak_hadiah where calon_id = c.id and jenis = 'voucher') then return new; end if;
  select * into a from uang_aturan where id = 1;
  loop
    k := 'VC-' || upper(substr(translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=01lIoO', ''), 1, 6));
    exit when char_length(k) = 9 and not exists (select 1 from ajak_hadiah where kode = k);
  end loop;
  insert into ajak_hadiah(jenis, kode, calon_id, pengajak_event, persen, berlaku_sampai)
  values ('voucher', k, c.id, c.ajak_event, coalesce(a.ajak_voucher_persen, 30), (now() at time zone 'Asia/Makassar')::date + coalesce(a.ajak_voucher_hari, 365));
  return new;
end $$;
revoke all on function public.ajak__voucher() from public, anon, authenticated;
drop trigger if exists ajak_voucher on public.pesanan;
create trigger ajak_voucher after insert or update of status on public.pesanan for each row execute function public.ajak__voucher();

-- Pemilik: info diskon untuk pesanan baru (apakah acara ini datang dari kode teman).
create or replace function public.ajak_info(p_event uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c calon_klien;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into c from calon_klien where event_id = p_event and ajak_event is not null and ajak_event <> p_event limit 1;
  if c.id is null then return null; end if;
  return jsonb_build_object('persen', (select ajak_teman_persen from uang_aturan where id = 1), 'kode', c.ajak_kode,
    'pengajak', (select coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug) from events e where e.id = c.ajak_event));
end $$;

-- Pemilik: cek voucher sebelum dipakai.
create or replace function public.voucher_cek(p_kode text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare h ajak_hadiah;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into h from ajak_hadiah where jenis = 'voucher' and kode = upper(btrim(coalesce(p_kode, '')));
  if h.id is null then raise exception 'Kode voucher tidak ditemukan' using errcode = 'P0002'; end if;
  if h.dipakai is not null then raise exception 'Voucher sudah dipakai' using errcode = 'P0001'; end if;
  if h.berlaku_sampai < (now() at time zone 'Asia/Makassar')::date then raise exception 'Voucher sudah lewat masa berlaku' using errcode = 'P0001'; end if;
  return jsonb_build_object('kode', h.kode, 'persen', h.persen, 'berlaku_sampai', h.berlaku_sampai,
    'pengajak', (select coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug) from events e where e.id = h.pengajak_event));
end $$;

-- Pemilik: buat pesanan dengan diskon teman dan/atau voucher. Potongan dihitung di sini dari harga normal (keduanya dari harga awal).
create or replace function public.ajak_pesanan_buat(p_event uuid, p_klien text, p_wa text, p_tanggal date, p_harga bigint, p_jaminan bigint default 0,
  p_teman boolean default false, p_voucher text default '') returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare c calon_klien; h ajak_hadiah; pt int := 0; pv int := 0; ct bigint := 0; cv bigint := 0; v uuid; ket text[] := '{}';
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_harga is null or p_harga < 0 then raise exception 'Jumlah tidak valid' using errcode = '22023'; end if;
  if p_teman then
    select * into c from calon_klien where event_id = p_event and ajak_event is not null and ajak_event <> p_event limit 1;
    if c.id is null then raise exception 'Acara ini tidak datang dari kode ajak teman' using errcode = 'P0001'; end if;
    pt := (select ajak_teman_persen from uang_aturan where id = 1);
    ct := round(p_harga * pt / 100.0);
    ket := ket || format('diskon ajak teman %s%% (kode %s) -%s', pt, c.ajak_kode, ct);
  end if;
  if nullif(btrim(coalesce(p_voucher, '')), '') is not null then
    perform voucher_cek(p_voucher);
    select * into h from ajak_hadiah where jenis = 'voucher' and kode = upper(btrim(p_voucher)) for update;
    if h.dipakai is not null then raise exception 'Voucher sudah dipakai' using errcode = 'P0001'; end if; -- dua pesanan bersamaan
    pv := h.persen; cv := round(p_harga * pv / 100.0);
    ket := ket || format('voucher %s %s%% -%s', h.kode, pv, cv);
  end if;
  v := pesanan_buat(p_event, p_klien, p_wa, p_tanggal, greatest(p_harga - ct - cv, 0), p_jaminan);
  if cardinality(ket) > 0 then
    update pesanan set catatan = left(format('Harga normal %s; %s', p_harga, array_to_string(ket, '; ')), 500) where id = v;
  end if;
  if ct > 0 or p_teman then
    insert into ajak_hadiah(jenis, calon_id, pengajak_event, untuk_event, persen, nilai, dipakai) values ('diskon_teman', c.id, c.ajak_event, p_event, pt, ct, now());
  end if;
  if h.id is not null then update ajak_hadiah set dipakai = now(), untuk_event = p_event, nilai = cv where id = h.id; end if;
  return v;
end $$;
revoke all on function public.ajak_info(uuid), public.voucher_cek(text), public.ajak_pesanan_buat(uuid, text, text, date, bigint, bigint, boolean, text) from public;
grant execute on function public.ajak_info(uuid), public.voucher_cek(text), public.ajak_pesanan_buat(uuid, text, text, date, bigint, bigint, boolean, text) to authenticated;
