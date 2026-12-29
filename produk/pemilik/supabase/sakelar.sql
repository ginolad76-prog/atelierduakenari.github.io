-- Sakelar website Kenari (29 Des 2026): pengumuman, layanan dan bagian halaman yang disembunyikan. Diatur pemilik dari dasbor, #website.
-- Ditulis dengan "public." seperti produk lain; supabase/gabung.py mengganti ke schema "kenari". Aman diulang. Batal: BATAL-sakelar.sql.
-- Tiap simpan = baris baru; versi lama tidak pernah diubah, jadi selalu bisa dikembalikan. Kunci "isian" = teks, harga, nomor WA, dan gambar website yang diubah; yang tidak ada = bawaan di website/index.html.
create table if not exists public.sakelar_versi (
  versi int primary key check (versi > 0),
  isi jsonb not null,
  dari int,                                           -- terisi = hasil "Kembalikan" dari versi itu (0 = bawaan)
  oleh uuid references auth.users(id) on delete set null,
  pada timestamptz not null default now()
);
alter table public.sakelar_versi enable row level security;  -- tanpa policy: hanya lewat fungsi di bawah
revoke all on public.sakelar_versi from anon, authenticated;

-- Dibaca setiap pengunjung: hanya yang sedang berlaku. Pengumuman mati atau lewat tanggal tidak ikut terkirim.
create or replace function public.sakelar_baca() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('versi', s.versi, 'isi',
      case when (s.isi #>> '{pengumuman,nyala}')::boolean and (s.isi #>> '{pengumuman,sampai}')::timestamptz > now() then s.isi else s.isi - 'pengumuman' end)
    from public.sakelar_versi s order by s.versi desc limit 1), '{"versi":0,"isi":{}}'::jsonb)
$$;

create or replace function public.sakelar__daftar(p jsonb, p_boleh text[]) returns void language plpgsql immutable set search_path = public as $$
declare x jsonb; n int := 0; lihat text[] := '{}';
begin
  if jsonb_typeof(p) is distinct from 'array' then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(x) <> 'string' or not (x #>> '{}') = any(p_boleh) or (x #>> '{}') = any(lihat) then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
    lihat := lihat || (x #>> '{}');
  end loop;
end $$;

-- Isi website. Daftar kolom dan batasnya sama dengan website/isian.json (dijaga uji-sakelar.mjs).
create or replace function public.sakelar__isian(p jsonb) returns void language plpgsql immutable set search_path = public as $$
declare k text; v jsonb; x jsonb; batas jsonb := '{"beranda.judul":50, "beranda.kalimat":90, "pilih.judul":45, "pilih.ket":70, "layanan.ket":70, "undangan-digital.singkat":30,
    "undangan-digital.ringkas":45, "undangan-digital.isi":140, "telepon-pesan-suara.singkat":30, "telepon-pesan-suara.ringkas":45,
    "telepon-pesan-suara.isi":140, "ipadbooth-acara.singkat":30, "ipadbooth-acara.ringkas":45, "ipadbooth-acara.isi":140, "qr-digicam.singkat":30,
    "qr-digicam.ringkas":45, "qr-digicam.isi":140, "buku-tamu-digital.singkat":30, "buku-tamu-digital.ringkas":45, "buku-tamu-digital.isi":140,
    "undangan.judul":45, "undangan.ket":80, "paket.judul":45, "paket.ket":80, "keepsake.nama":30, "keepsake.harga":"harga", "keepsake.cocok":90,
    "keepsake.isi":"daftar", "love-story.nama":30, "love-story.harga":"harga", "love-story.cocok":90, "love-story.isi":"daftar", "heritage.nama":30,
    "heritage.harga":"harga", "heritage.cocok":90, "heritage.isi":"daftar", "cara.judul":60, "langkah1.judul":28, "langkah1.isi":80, "langkah2.judul":28,
    "langkah2.isi":80, "langkah3.judul":28, "langkah3.isi":80, "langkah4.judul":28, "langkah4.isi":80, "langkah5.judul":28, "langkah5.isi":80,
    "cara.serah":120, "tanya.judul":45, "tanya1.tanya":60, "tanya1.jawab":260, "tanya2.tanya":60, "tanya2.jawab":260, "tanya3.tanya":60,
    "tanya3.jawab":260, "tanya4.tanya":60, "tanya4.jawab":260, "tanya5.tanya":60, "tanya5.jawab":260, "tanya6.tanya":60, "tanya6.jawab":260,
    "tanya7.tanya":60, "tanya7.jawab":260, "tanya8.tanya":60, "tanya8.jawab":260, "tanya9.tanya":60, "tanya9.jawab":260, "kontak.judul":45,
    "kontak.ket":80, "kontak.jam":90, "kontak.kota":40, "kontak.wa":"wa", "kontak.instagram":"ig"}';
  jenis text; teks text;
begin
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 30000 then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p) loop
    if k ~ '\.gambar$' and batas ? replace(k, '.gambar', '.isi') and k !~ '^langkah' then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^_website/[a-z0-9-]{8,60}\.jpg$' then raise exception 'Gambar tidak dikenal' using errcode = '22023'; end if;
      continue;
    end if;
    jenis := batas ->> k;
    if jenis is null then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
    if jenis = 'harga' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2 or exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'number' or e #>> '{}' !~ '^[0-9]{4,9}$') then
        raise exception 'Harga paket belum benar' using errcode = '22023'; end if;
      if (v ->> 0)::int < 1000 or (v ->> 1)::int < (v ->> 0)::int or (v ->> 1)::int > 100000000 then raise exception 'Harga paket belum benar' using errcode = '22023'; end if;
      continue;
    end if;
    if jenis = 'daftar' then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) not between 1 and 8 then raise exception 'Isi paket 1 sampai 8 baris' using errcode = '22023'; end if;
    else v := jsonb_build_array(v); end if;
    for x in select * from jsonb_array_elements(v) loop
      teks := x #>> '{}';
      if jsonb_typeof(x) <> 'string' or trim(teks) = '' then raise exception 'Ada tulisan yang kosong' using errcode = '22023'; end if;
      if teks ~ '[<>]' then raise exception 'Tanda < dan > tidak boleh dipakai' using errcode = '22023'; end if;
      if jenis = 'wa' and teks !~ '^628[0-9]{8,11}$' then raise exception 'Nomor WhatsApp belum benar' using errcode = '22023'; end if;
      if jenis = 'ig' and teks !~ '^[A-Za-z0-9._]{1,30}$' then raise exception 'Nama Instagram belum benar' using errcode = '22023'; end if;
      if char_length(teks) > (case when jenis ~ '^[0-9]+$' then jenis::int else 90 end) then raise exception 'Tulisan terlalu panjang: %', left(teks, 30) using errcode = '22023'; end if;
    end loop;
  end loop;
end $$;

create or replace function public.sakelar__periksa(p jsonb) returns void language plpgsql stable set search_path = public as $$
declare g jsonb; k text; t timestamptz;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_object_keys(p) x where x not in ('pengumuman', 'layanan', 'bagian', 'tutup', 'isian')) then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
  if p ? 'layanan' then
    perform public.sakelar__daftar(p -> 'layanan', array['undangan-digital', 'telepon-pesan-suara', 'ipadbooth-acara', 'qr-digicam', 'buku-tamu-digital']);
    if jsonb_array_length(p -> 'layanan') > 4 then raise exception 'Sisakan minimal satu layanan yang tampil' using errcode = '22023'; end if;
  end if;
  if p ? 'bagian' then perform public.sakelar__daftar(p -> 'bagian', array['undangan', 'paket', 'cara', 'tanya']); end if;
  if p ? 'tutup' then perform public.sakelar__daftar(p -> 'tutup', array['telepon-pesan-suara', 'qr-digicam', 'kuis-pengantin', 'layar-acara']); end if;
  if p ? 'isian' then perform public.sakelar__isian(p -> 'isian'); end if;
  if not p ? 'pengumuman' then return; end if;
  g := p -> 'pengumuman';
  if jsonb_typeof(g) <> 'object' or jsonb_typeof(g -> 'nyala') is distinct from 'boolean'
    or exists (select 1 from jsonb_object_keys(g) x where x not in ('nyala', 'judul', 'isi', 'jenis', 'sampai', 'tempat')) then raise exception 'Isian tidak dikenal' using errcode = '22023'; end if;
  foreach k in array array['judul', 'isi'] loop
    if g ? k and jsonb_typeof(g -> k) <> 'string' or char_length(coalesce(g ->> k, '')) > (case k when 'judul' then 40 else 160 end) then
      raise exception '%', case k when 'judul' then 'Judul paling panjang 40 huruf' else 'Isi paling panjang 160 huruf' end using errcode = '22023'; end if;
    if g ->> k ~ '[<>]' then raise exception 'Tanda < dan > tidak boleh dipakai' using errcode = '22023'; end if;
  end loop;
  if g ? 'jenis' and coalesce(g ->> 'jenis', '') not in ('kabar', 'libur', 'gangguan') then raise exception 'Jenis pengumuman tidak dikenal' using errcode = '22023'; end if;
  if g ? 'tempat' then perform public.sakelar__daftar(g -> 'tempat', array['website', 'tamu']); end if;
  if not (g ->> 'nyala')::boolean then
    if octet_length(g::text) > 2000 then raise exception 'Isian terlalu panjang' using errcode = '22023'; end if;
    return;
  end if;
  if trim(coalesce(g ->> 'judul', '')) = '' then raise exception 'Judul pengumuman belum diisi' using errcode = '22023'; end if;
  if not g ? 'jenis' then raise exception 'Jenis pengumuman belum dipilih' using errcode = '22023'; end if;
  if coalesce(jsonb_array_length(g -> 'tempat'), 0) = 0 then raise exception 'Pilih minimal satu tempat pengumuman' using errcode = '22023'; end if;
  begin t := case when g ->> 'sampai' ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$' then (g ->> 'sampai')::timestamptz end;
  exception when others then t := null; end;
  if t is null or t <= now() or t > now() + interval '60 days' then raise exception 'Waktu berhenti harus sesudah sekarang dan paling lama 60 hari' using errcode = '22023'; end if;
end $$;

-- p_dari = versi yang sedang dilihat pemilik; berbeda = sudah diubah di HP lain.
create or replace function public.sakelar__tambah(p_isi jsonb, p_dari int, p_asal int) returns int language plpgsql volatile security definer set search_path = public as $$
declare v int;
begin
  perform pg_advisory_xact_lock(hashtext('kenari.sakelar'));
  select coalesce(max(versi), 0) into v from public.sakelar_versi;
  if p_dari is distinct from v then raise exception 'Baru saja diubah di HP lain. Muat ulang dulu.' using errcode = '40001'; end if;
  insert into public.sakelar_versi(versi, isi, dari, oleh) values (v + 1, p_isi, p_asal, auth.uid());
  return v + 1;
end $$;
create or replace function public.sakelar_simpan(p_isi jsonb, p_dari int) returns int language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  perform public.sakelar__periksa(p_isi);
  return public.sakelar__tambah(p_isi, p_dari, null);
end $$;
create or replace function public.sakelar_kembalikan(p_versi int, p_dari int) returns int language plpgsql volatile security definer set search_path = public as $$
declare i jsonb := '{}';
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  if p_versi is distinct from 0 then
    select isi into i from public.sakelar_versi where versi = p_versi;
    if not found then raise exception 'Versi itu tidak ditemukan' using errcode = 'P0002'; end if;
  end if;
  return public.sakelar__tambah(i, p_dari, p_versi);
end $$;
create or replace function public.sakelar_riwayat() returns table (versi int, isi jsonb, dari int, pada timestamptz) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  return query select s.versi, s.isi, s.dari, s.pada from public.sakelar_versi s order by s.versi desc limit 30;
end $$;

-- Gambar website: folder "_website" di bucket publik "undangan" (slug acara tidak pernah berawalan garis bawah). Hanya pemilik; berkas tidak pernah ditimpa, jadi versi lama selalu bisa dikembalikan.
do $$ begin
  if to_regclass('storage.objects') is null then return; end if; -- database uji tanpa Storage
  execute 'drop policy if exists undangan_pemilik_website on storage.objects';
  execute $p$create policy undangan_pemilik_website on storage.objects for insert to authenticated
    with check (bucket_id = 'undangan' and name ~ '^_website/[a-z0-9-]{8,60}\.jpg$' and public.is_pemilik())$p$;
end $$;

revoke all on function public.sakelar__isian(jsonb), public.sakelar__daftar(jsonb, text[]), public.sakelar__periksa(jsonb), public.sakelar__tambah(jsonb, int, int) from public, anon, authenticated;
revoke all on function public.sakelar_simpan(jsonb, int), public.sakelar_kembalikan(int, int), public.sakelar_riwayat() from public, anon;
grant execute on function public.sakelar_simpan(jsonb, int), public.sakelar_kembalikan(int, int), public.sakelar_riwayat() to authenticated;
grant execute on function public.sakelar_baca() to anon, authenticated;
