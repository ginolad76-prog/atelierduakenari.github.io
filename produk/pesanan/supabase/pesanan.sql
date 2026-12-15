-- Pesanan & Uang · Atelier Dua Kenari (gelombang 1 sisi usaha: saran 14–20).
-- Satu pesanan per acara: total, jadwal bayar (DP → tanggal terkunci, pelunasan H-n, jaminan alat), invoice & kuitansi bernomor urut,
-- klien mengunggah bukti transfer lewat tautan rahasia → pemilik menandai cocok/tidak. Pembayaran otomatis (Midtrans) belum ada.
-- Jalankan SETELAH produk/undangan-digital/supabase/schema.sql (butuh events, is_pemilik). Aman diulang. Tidak mengubah events/guests.
-- Batalkan: BATAL-pesanan.sql.
-- Keuangan HANYA untuk pemilik (RLS is_pemilik). Klien hanya melihat pesanannya sendiri lewat fungsi pesanan_klien(token).
-- Kru tidak punya jalan ke tabel atau fungsi di sini.

create extension if not exists pgcrypto;

-- ---------- Aturan pembayaran (satu baris, diatur pemilik di dasbor) ----------
-- contoh = true: angka bawaan belum dipastikan pemilik; dasbor & invoice menandainya "contoh".
create table if not exists public.uang_aturan (
  id smallint primary key default 1 check (id = 1),
  dp_persen smallint not null default 30 check (dp_persen between 0 and 100),
  lunas_hari smallint not null default 7 check (lunas_hari between 0 and 90),          -- pelunasan H-n sebelum acara
  tahan_hari smallint not null default 3 check (tahan_hari between 1 and 30),          -- tanggal ditahan sekian hari menunggu DP
  aturan_batal text not null default 'Batal lebih dari 30 hari sebelum acara: DP kembali 50%. Batal 30 hari atau kurang: DP hangus. Pindah tanggal gratis 1 kali. Uang kembali dalam 7 hari kerja.'
    check (char_length(aturan_batal) <= 800),
  rekening text not null default '' check (char_length(rekening) <= 300),             -- tujuan transfer, tampil di invoice
  contoh boolean not null default true,
  diubah timestamptz not null default now()
);
insert into public.uang_aturan(id) values (1) on conflict do nothing;

create sequence if not exists public.uang_no_invoice;
create sequence if not exists public.uang_no_kuitansi;

create table if not exists public.pesanan (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique references public.events(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),             -- tautan klien (rahasia)
  klien_nama text not null check (char_length(klien_nama) between 1 and 80),
  klien_wa text check (klien_wa is null or klien_wa ~ '^[0-9]{8,15}$'),
  tanggal_acara date not null,
  total bigint not null check (total between 0 and 10000000000),
  status text not null default 'ditahan' check (status in ('ditahan', 'terkunci', 'lunas', 'batal')),
  ditahan_sampai date,                                                                -- tanggal acara ditahan sampai DP masuk
  aturan_batal text not null default '' check (char_length(aturan_batal) <= 800),    -- disalin dari aturan saat pesanan dibuat
  catatan text not null default '' check (char_length(catatan) <= 500),
  dibuat timestamptz not null default now()
);
create table if not exists public.tagihan (
  id uuid primary key default gen_random_uuid(),
  pesanan_id uuid not null references public.pesanan(id) on delete cascade,
  jenis text not null check (jenis in ('dp', 'pelunasan', 'jaminan', 'lain')),
  judul text not null check (char_length(judul) between 1 and 80),
  jumlah bigint not null check (jumlah between 0 and 10000000000),
  jatuh_tempo date not null,
  nomor text not null unique,                                                         -- INV-2026-0001
  dibuat timestamptz not null default now()
);
create table if not exists public.pembayaran (
  id uuid primary key default gen_random_uuid(),
  tagihan_id uuid not null references public.tagihan(id) on delete cascade,
  jumlah bigint not null check (jumlah between 1 and 10000000000),
  cara text not null check (cara in ('transfer', 'tunai', 'qris')),
  dari_klien boolean not null default false,
  bukti bytea check (bukti is null or octet_length(bukti) <= 600000),                -- foto bukti (JPEG kecil dari HP klien)
  catatan text not null default '' check (char_length(catatan) <= 200),
  status text not null default 'menunggu' check (status in ('menunggu', 'cocok', 'ditolak')),
  nomor_kuitansi text unique,                                                         -- KW-2026-0001, diberi saat cocok
  diputus timestamptz,
  dibuat timestamptz not null default now()
);
create index if not exists tagihan_pesanan on public.tagihan (pesanan_id);
create index if not exists pembayaran_tagihan on public.pembayaran (tagihan_id);

-- ---------- Hak: hanya pemilik ----------
do $$
declare t text;
begin
  foreach t in array array['uang_aturan', 'pesanan', 'tagihan', 'pembayaran'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists uang_pemilik on public.%I', t);
    execute format('create policy uang_pemilik on public.%I for all to authenticated using (public.is_pemilik()) with check (public.is_pemilik())', t);
  end loop;
end $$;
revoke all on sequence public.uang_no_invoice, public.uang_no_kuitansi from anon, authenticated;
-- Nomor & status hanya diatur fungsi di bawah, supaya nomor urut tidak bisa diubah tangan.
revoke insert, update, delete on public.tagihan, public.pembayaran from authenticated;
grant update (judul, jumlah, jatuh_tempo) on public.tagihan to authenticated;
grant update (catatan) on public.pembayaran to authenticated;
revoke update on public.pesanan from authenticated;
grant update (klien_nama, klien_wa, tanggal_acara, total, ditahan_sampai, aturan_batal, catatan) on public.pesanan to authenticated;
revoke insert on public.pesanan from authenticated;

-- ---------- Internal ----------
create or replace function public.uang__nomor(p_awal text, p_seq regclass) returns text
language sql volatile security definer set search_path = public as $$
  select p_awal || '-' || to_char(now() at time zone 'Asia/Makassar', 'YYYY') || '-' || lpad(nextval(p_seq)::text, 4, '0')
$$;
create or replace function public.uang__tagih(p_pesanan uuid, p_jenis text, p_judul text, p_jumlah bigint, p_tempo date) returns uuid
language sql volatile security definer set search_path = public as $$
  insert into tagihan(pesanan_id, jenis, judul, jumlah, jatuh_tempo, nomor)
  values (p_pesanan, p_jenis, p_judul, p_jumlah, p_tempo, uang__nomor('INV', 'public.uang_no_invoice')) returning id
$$;
-- Status pesanan dari uang yang sudah cocok: DP lunas → terkunci; semua tagihan lunas → lunas. Batal tidak disentuh.
create or replace function public.uang__segarkan(p_pesanan uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare dp_ok boolean; semua_ok boolean;
begin
  select coalesce(bool_and(t.masuk >= t.jumlah) filter (where t.jenis = 'dp'), true), coalesce(bool_and(t.masuk >= t.jumlah), false)
    into dp_ok, semua_ok
  from (select tg.jenis, tg.jumlah, coalesce((select sum(p.jumlah) from pembayaran p where p.tagihan_id = tg.id and p.status = 'cocok'), 0) masuk
        from tagihan tg where tg.pesanan_id = p_pesanan) t;
  update pesanan set status = case when semua_ok then 'lunas' when dp_ok then 'terkunci' else 'ditahan' end
  where id = p_pesanan and status <> 'batal';
end $$;
revoke all on function public.uang__nomor(text, regclass), public.uang__tagih(uuid, text, text, bigint, date), public.uang__segarkan(uuid) from public, anon, authenticated;

-- ---------- Pemilik ----------
-- Buat pesanan untuk satu acara: tagihan DP (jatuh tempo = batas tahan), pelunasan (H-lunas_hari), dan jaminan alat bila ada.
create or replace function public.pesanan_buat(p_event uuid, p_klien text, p_wa text, p_tanggal date, p_total bigint, p_jaminan bigint default 0)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare a uang_aturan; v uuid; dp bigint; tahan date; lunas date;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_total is null or p_total < 0 or coalesce(p_jaminan, 0) < 0 then raise exception 'Jumlah tidak valid' using errcode = '22023'; end if;
  select * into a from uang_aturan where id = 1;
  dp := round(p_total * a.dp_persen / 100.0);
  tahan := least((now() at time zone 'Asia/Makassar')::date + a.tahan_hari, p_tanggal);
  lunas := greatest(p_tanggal - a.lunas_hari, (now() at time zone 'Asia/Makassar')::date);
  insert into pesanan(event_id, klien_nama, klien_wa, tanggal_acara, total, ditahan_sampai, aturan_batal)
  values (p_event, btrim(p_klien), nullif(regexp_replace(coalesce(p_wa, ''), '[^0-9]', '', 'g'), ''), p_tanggal, p_total, tahan, a.aturan_batal)
  returning id into v;
  if dp > 0 then perform uang__tagih(v, 'dp', format('DP %s%% (kunci tanggal)', a.dp_persen), dp, tahan); end if;
  if p_total - dp > 0 then perform uang__tagih(v, 'pelunasan', 'Pelunasan', p_total - dp, lunas); end if;
  if coalesce(p_jaminan, 0) > 0 then perform uang__tagih(v, 'jaminan', 'Uang jaminan alat (kembali setelah alat dicek)', p_jaminan, lunas); end if;
  perform uang__segarkan(v);
  return v;
end $$;

-- Tagihan tambahan (jam tambahan, cetak, dll.).
create or replace function public.tagihan_tambah(p_pesanan uuid, p_judul text, p_jumlah bigint, p_tempo date) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v uuid;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if not exists (select 1 from pesanan where id = p_pesanan) then raise exception 'Pesanan tidak ditemukan' using errcode = 'P0002'; end if;
  v := uang__tagih(p_pesanan, 'lain', btrim(p_judul), p_jumlah, p_tempo);
  perform uang__segarkan(p_pesanan);
  return v;
end $$;

-- Pemilik mencatat uang yang diterima langsung (tunai/transfer yang sudah dicek): langsung cocok + kuitansi.
create or replace function public.bayar_catat(p_tagihan uuid, p_jumlah bigint, p_cara text, p_catatan text default '') returns text
language plpgsql volatile security definer set search_path = public as $$
declare p uuid; k text;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select pesanan_id into p from tagihan where id = p_tagihan;
  if p is null then raise exception 'Tagihan tidak ditemukan' using errcode = 'P0002'; end if;
  k := uang__nomor('KW', 'public.uang_no_kuitansi');
  insert into pembayaran(tagihan_id, jumlah, cara, catatan, status, nomor_kuitansi, diputus)
  values (p_tagihan, p_jumlah, p_cara, left(coalesce(p_catatan, ''), 200), 'cocok', k, now());
  perform uang__segarkan(p);
  return k;
end $$;

-- Pemilik memutus bukti transfer dari klien: cocok (dapat nomor kuitansi) atau ditolak. Sekali putus; ulangi = hasil sama.
create or replace function public.bayar_putus(p_bayar uuid, p_cocok boolean, p_catatan text default '') returns text
language plpgsql volatile security definer set search_path = public as $$
declare b pembayaran; p uuid;
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into b from pembayaran where id = p_bayar for update;
  if b.id is null then raise exception 'Pembayaran tidak ditemukan' using errcode = 'P0002'; end if;
  if b.status <> 'menunggu' then return b.status; end if;
  update pembayaran set status = case when p_cocok then 'cocok' else 'ditolak' end, diputus = now(),
    nomor_kuitansi = case when p_cocok then uang__nomor('KW', 'public.uang_no_kuitansi') end,
    catatan = left(coalesce(nullif(p_catatan, ''), catatan), 200)
  where id = b.id;
  select pesanan_id into p from tagihan where id = b.tagihan_id;
  perform uang__segarkan(p);
  return case when p_cocok then 'cocok' else 'ditolak' end;
end $$;

-- Batal / aktifkan lagi. Uang yang sudah masuk tidak dihapus; pengembalian dicatat pemilik di buku uang.
create or replace function public.pesanan_batal(p_pesanan uuid, p_batal boolean) returns text
language plpgsql volatile security definer set search_path = public as $$
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_batal then update pesanan set status = 'batal' where id = p_pesanan;
  else update pesanan set status = 'ditahan' where id = p_pesanan and status = 'batal'; perform uang__segarkan(p_pesanan); end if;
  return (select status from pesanan where id = p_pesanan);
end $$;

-- Foto bukti transfer (base64) untuk dilihat pemilik.
create or replace function public.bayar_foto(p_bayar uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  return (select encode(bukti, 'base64') from pembayaran where id = p_bayar);
end $$;

-- ---------- Klien (tautan rahasia) ----------
-- Invoice, kuitansi, status, aturan batal, rekening. Tanpa total untung, honor, atau data acara lain.
create or replace function public.pesanan_klien(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'klien', p.klien_nama, 'tanggal', p.tanggal_acara, 'status', p.status, 'ditahan_sampai', p.ditahan_sampai, 'total', p.total,
    'acara', coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), 'Acara'),
    'aturan_batal', p.aturan_batal, 'rekening', a.rekening, 'contoh', a.contoh, 'sekarang', now(),
    'tagihan', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nomor', t.nomor, 'jenis', t.jenis, 'judul', t.judul, 'jumlah', t.jumlah,
        'jatuh_tempo', t.jatuh_tempo, 'dibuat', t.dibuat,
        'masuk', coalesce((select sum(b.jumlah) from pembayaran b where b.tagihan_id = t.id and b.status = 'cocok'), 0),
        'bayar', coalesce((select jsonb_agg(jsonb_build_object('jumlah', b.jumlah, 'cara', b.cara, 'status', b.status, 'kuitansi', b.nomor_kuitansi,
            'tanggal', coalesce(b.diputus, b.dibuat)) order by b.dibuat) from pembayaran b where b.tagihan_id = t.id), '[]'))
      order by t.jatuh_tempo, t.dibuat) from tagihan t where t.pesanan_id = p.id), '[]'))
  from pesanan p join events e on e.id = p.event_id cross join uang_aturan a
  where a.id = 1 and char_length(coalesce(p_token, '')) = 36 and p.token = p_token
$$;

-- Klien mengirim bukti transfer untuk satu tagihan. Maks. 5 bukti menunggu per pesanan (cegah banjir).
create or replace function public.bayar_bukti(p_token text, p_tagihan uuid, p_jumlah bigint, p_foto text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare p pesanan; img bytea;
begin
  select * into p from pesanan where char_length(coalesce(p_token, '')) = 36 and token = p_token;
  if p.id is null or not exists (select 1 from tagihan where id = p_tagihan and pesanan_id = p.id) then
    raise exception 'Tautan pembayaran tidak dikenali' using errcode = 'P0002';
  end if;
  if p.status = 'batal' then raise exception 'Pesanan ini sudah dibatalkan. Hubungi Atelier Dua Kenari.' using errcode = 'P0001'; end if;
  if p_jumlah is null or p_jumlah < 1 or p_jumlah > 10000000000 then raise exception 'Isi jumlah yang ditransfer' using errcode = '22023'; end if;
  begin img := decode(coalesce(p_foto, ''), 'base64'); exception when others then img := null; end;
  if img is null or octet_length(img) < 1000 or octet_length(img) > 600000
     or not (substr(img, 1, 3) = '\xffd8ff'::bytea or substr(img, 1, 8) = '\x89504e470d0a1a0a'::bytea) then
    raise exception 'Foto bukti tidak terbaca. Pilih foto atau tangkapan layar bukti transfer.' using errcode = '22023';
  end if;
  if (select count(*) from pembayaran b join tagihan t on t.id = b.tagihan_id where t.pesanan_id = p.id and b.status = 'menunggu') >= 5 then
    raise exception 'Bukti sebelumnya masih dicek. Tunggu kabar dari Atelier Dua Kenari.' using errcode = 'P0001';
  end if;
  insert into pembayaran(tagihan_id, jumlah, cara, dari_klien, bukti) values (p_tagihan, p_jumlah, 'transfer', true, img);
  return 'menunggu';
end $$;

revoke all on function public.pesanan_buat(uuid, text, text, date, bigint, bigint), public.tagihan_tambah(uuid, text, bigint, date),
  public.bayar_catat(uuid, bigint, text, text), public.bayar_putus(uuid, boolean, text), public.pesanan_batal(uuid, boolean), public.bayar_foto(uuid),
  public.pesanan_klien(text), public.bayar_bukti(text, uuid, bigint, text) from public;
grant execute on function public.pesanan_buat(uuid, text, text, date, bigint, bigint), public.tagihan_tambah(uuid, text, bigint, date),
  public.bayar_catat(uuid, bigint, text, text), public.bayar_putus(uuid, boolean, text), public.pesanan_batal(uuid, boolean), public.bayar_foto(uuid) to authenticated;
grant execute on function public.pesanan_klien(text), public.bayar_bukti(text, uuid, bigint, text) to anon, authenticated;
