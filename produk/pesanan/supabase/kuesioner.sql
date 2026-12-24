-- Kuesioner klien + portal acara satu halaman (riset 16 Des 2026, gelombang 1). Butuh pesanan.sql dan kru-acara.sql.
-- Klien mengisi lewat halaman tagihan yang sama (produk/pesanan/#t=<token>); pemilik melihat jawaban di tab Uang
-- dan menyalinnya ke brief kru (hanya kolom brief yang masih kosong). Dua sakelar di uang_aturan, bawaan MATI.
-- Edit klien dikunci 2 hari sebelum acara. Aman diulang. Batal: BATAL-kuesioner.sql.

alter table public.uang_aturan add column if not exists kuesioner_aktif boolean not null default false;
alter table public.uang_aturan add column if not exists portal_aktif boolean not null default false;

create table if not exists public.kuesioner (
  pesanan_id uuid primary key references public.pesanan(id) on delete cascade,
  narahubung_nama text not null default '' check (char_length(narahubung_nama) <= 40),
  narahubung_wa text check (narahubung_wa is null or narahubung_wa ~ '^[0-9]{8,15}$'),
  gedung text not null default '' check (char_length(gedung) <= 120),
  alamat text not null default '' check (char_length(alamat) <= 300),
  peta text not null default '' check (peta = '' or (char_length(peta) <= 500 and peta ~ '^https://[^[:space:]<>"]+$')),
  jam_masuk time,                                                              -- boleh masuk gedung
  jam_mulai time,                                                              -- acara mulai
  jam_selesai time,                                                            -- acara selesai
  tamu int check (tamu between 1 and 5000),                                    -- perkiraan jumlah tamu
  listrik text check (listrik in ('ada', 'tidak', 'tanya')),                   -- listrik dekat area kami
  sinyal text check (sinyal in ('bagus', 'lemah', 'tidak_ada', 'tidak_tahu')),
  vendor text not null default '' check (char_length(vendor) <= 500),          -- WO, dekor, foto, MC
  catatan text not null default '' check (char_length(catatan) <= 800),
  izin_portofolio text check (izin_portofolio in ('ya', 'tanpa_wajah', 'tidak')),
  diubah timestamptz not null default now(),
  disalin timestamptz                                                          -- terakhir disalin ke brief kru
);

alter table public.kuesioner enable row level security;
revoke all on public.kuesioner from anon;
revoke insert, update, delete on public.kuesioner from authenticated;
grant select on public.kuesioner to authenticated;
drop policy if exists kuesioner_pemilik on public.kuesioner;
create policy kuesioner_pemilik on public.kuesioner for select to authenticated using (public.is_pemilik());

-- Klien: sakelar, status kunci, dan isian yang sudah tersimpan. Token salah = null.
create or replace function public.kuesioner_klien(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'kuesioner', a.kuesioner_aktif, 'portal', a.portal_aktif,
    'kunci', p.status = 'batal' or p.tanggal_acara - 2 <= (now() at time zone 'Asia/Makassar')::date,
    'isi', case when a.kuesioner_aktif then (select to_jsonb(k) - 'pesanan_id' - 'disalin' from kuesioner k where k.pesanan_id = p.id) end)
  from pesanan p cross join uang_aturan a
  where a.id = 1 and char_length(coalesce(p_token, '')) = 36 and p.token = p_token
$$;

-- Klien menyimpan isian (boleh sebagian). Hanya kolom yang dikenal dibaca; teks dipotong ke batasnya.
create or replace function public.kuesioner_simpan(p_token text, p_isi jsonb) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  p pesanan; a uang_aturan;
  t text; wa text; jam time[] := '{}'; n int;
begin
  select * into p from pesanan where char_length(coalesce(p_token, '')) = 36 and token = p_token;
  if p.id is null then raise exception 'Tautan tidak dikenali. Minta tautan baru ke Atelier Dua Kenari.' using errcode = 'P0002'; end if;
  select * into a from uang_aturan where id = 1;
  if not a.kuesioner_aktif then raise exception 'Kuesioner belum dibuka. Hubungi Atelier Dua Kenari.' using errcode = 'P0001'; end if;
  if p.status = 'batal' then raise exception 'Pesanan ini sudah dibatalkan.' using errcode = 'P0001'; end if;
  if p.tanggal_acara - 2 <= (now() at time zone 'Asia/Makassar')::date then
    raise exception 'Isian sudah dikunci karena acara tinggal 2 hari lagi. Kabari perubahan lewat WhatsApp.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_isi) is distinct from 'object' or octet_length(p_isi::text) > 8000 then
    raise exception 'Isian tidak terbaca. Muat ulang halaman lalu coba lagi.' using errcode = '22023';
  end if;

  wa := regexp_replace(coalesce(p_isi->>'narahubung_wa', ''), '\D', '', 'g');
  if wa like '62%' then wa := '0' || substr(wa, 3); end if;
  if wa = '' then wa := null; elsif wa !~ '^[0-9]{8,15}$' then
    raise exception 'Nomor WhatsApp narahubung tidak dikenali. Contoh: 0812 3456 7890.' using errcode = '22023';
  end if;
  t := btrim(coalesce(p_isi->>'peta', ''));
  if t <> '' and (char_length(t) > 500 or t !~ '^https://[^[:space:]<>"]+$') then
    raise exception 'Tautan peta harus diawali https:// (salin dari Google Maps).' using errcode = '22023';
  end if;
  foreach t in array array['jam_masuk', 'jam_mulai', 'jam_selesai'] loop
    begin jam := jam || nullif(btrim(coalesce(p_isi->>t, '')), '')::time;
    exception when others then raise exception 'Jam tidak terbaca. Pakai format 08.30.' using errcode = '22023'; end;
  end loop;
  t := regexp_replace(coalesce(p_isi->>'tamu', ''), '\D', '', 'g');
  n := case when t = '' then null when char_length(t) > 5 then 99999 else t::int end;
  if n is not null and n not between 1 and 5000 then raise exception 'Jumlah tamu antara 1 dan 5000.' using errcode = '22023'; end if;
  if coalesce(p_isi->>'listrik', '') not in ('', 'ada', 'tidak', 'tanya')
     or coalesce(p_isi->>'sinyal', '') not in ('', 'bagus', 'lemah', 'tidak_ada', 'tidak_tahu')
     or coalesce(p_isi->>'izin_portofolio', '') not in ('', 'ya', 'tanpa_wajah', 'tidak') then
    raise exception 'Pilihan tidak dikenali. Muat ulang halaman lalu coba lagi.' using errcode = '22023';
  end if;

  insert into kuesioner as k (pesanan_id, narahubung_nama, narahubung_wa, gedung, alamat, peta, jam_masuk, jam_mulai, jam_selesai,
                              tamu, listrik, sinyal, vendor, catatan, izin_portofolio, diubah)
  values (p.id, left(btrim(coalesce(p_isi->>'narahubung_nama', '')), 40), wa, left(btrim(coalesce(p_isi->>'gedung', '')), 120),
          left(btrim(coalesce(p_isi->>'alamat', '')), 300), btrim(coalesce(p_isi->>'peta', '')), jam[1], jam[2], jam[3], n,
          nullif(p_isi->>'listrik', ''), nullif(p_isi->>'sinyal', ''), left(btrim(coalesce(p_isi->>'vendor', '')), 500),
          left(btrim(coalesce(p_isi->>'catatan', '')), 800), nullif(p_isi->>'izin_portofolio', ''), now())
  on conflict (pesanan_id) do update set
    narahubung_nama = excluded.narahubung_nama, narahubung_wa = excluded.narahubung_wa, gedung = excluded.gedung, alamat = excluded.alamat,
    peta = excluded.peta, jam_masuk = excluded.jam_masuk, jam_mulai = excluded.jam_mulai, jam_selesai = excluded.jam_selesai,
    tamu = excluded.tamu, listrik = excluded.listrik, sinyal = excluded.sinyal, vendor = excluded.vendor, catatan = excluded.catatan,
    izin_portofolio = excluded.izin_portofolio, diubah = now();
  return 'tersimpan';
end $$;

-- Pemilik: salin jawaban ke brief kru. Kolom brief yang sudah terisi TIDAK ditimpa; yang berbeda dikembalikan untuk dicek.
create or replace function public.kuesioner_salin(p_pesanan uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  k kuesioner; e uuid; b jsonb; patch jsonb := '{}'; diisi text[] := '{}'; beda jsonb := '[]';
  r record;
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  select * into k from kuesioner where pesanan_id = p_pesanan;
  if k.pesanan_id is null then raise exception 'Klien belum mengisi kuesioner.' using errcode = 'P0002'; end if;
  select event_id into e from pesanan where id = p_pesanan;
  insert into kru_brief(event_id) values (e) on conflict (event_id) do nothing;
  select to_jsonb(x) into b from kru_brief x where event_id = e for update;
  for r in select * from (values
      ('tempat', 'Tempat', nullif(k.gedung, '')), ('peta', 'Peta', nullif(k.peta, '')),
      ('pj_nama', 'Penanggung jawab', nullif(k.narahubung_nama, '')), ('pj_wa', 'WA penanggung jawab', k.narahubung_wa),
      ('jam_masuk', 'Jam masuk gedung', k.jam_masuk::text), ('jam_mulai', 'Jam acara mulai', k.jam_mulai::text),
      ('jam_bongkar', 'Jam bongkar', k.jam_selesai::text),
      ('sinyal', 'Sinyal', case when k.sinyal <> 'tidak_tahu' then k.sinyal end),
      ('colokan', 'Colokan listrik', case k.listrik when 'ada' then 'Kata klien: ada listrik dekat area kami'
                                                    when 'tidak' then 'Kata klien: tidak ada listrik dekat area, bawa terminal panjang'
                                                    when 'tanya' then 'Kata klien: belum tahu, tanyakan ke WO/gedung' end)
    ) v(kolom, label, nilai) where nilai is not null
  loop
    if coalesce(b->>r.kolom, '') = '' then
      patch := patch || jsonb_build_object(r.kolom, r.nilai); diisi := diisi || r.label;
    elsif b->>r.kolom <> r.nilai then
      beda := beda || jsonb_build_object('label', r.label, 'brief', b->>r.kolom, 'klien', r.nilai);
    end if;
  end loop;
  if patch <> '{}' then
    update kru_brief x set (tempat, peta, pj_nama, pj_wa, jam_masuk, jam_mulai, jam_bongkar, sinyal, colokan, diubah) =
      (select n.tempat, n.peta, n.pj_nama, n.pj_wa, n.jam_masuk, n.jam_mulai, n.jam_bongkar, n.sinyal, n.colokan, now()
       from jsonb_populate_record(null::kru_brief, b || patch) n)
    where x.event_id = e;
  end if;
  update kuesioner set disalin = now() where pesanan_id = p_pesanan;
  return jsonb_build_object('diisi', to_jsonb(diisi), 'beda', beda);
end $$;

revoke all on function public.kuesioner_klien(text), public.kuesioner_simpan(text, jsonb), public.kuesioner_salin(uuid) from public;
grant execute on function public.kuesioner_klien(text), public.kuesioner_simpan(text, jsonb) to anon, authenticated;
revoke execute on function public.kuesioner_salin(uuid) from anon;
grant execute on function public.kuesioner_salin(uuid) to authenticated;
