-- Tamu catin: pengantin mengelola daftar tamunya sendiri lewat link tagihan (pesanan.token) + PIN 4 angka dari pemilik.
-- Butuh schema.sql, pintu.sql, pesanan.sql, staf.sql. Aman diulang. Batal: BATAL-catin.sql. Kolom events/guests tidak berubah.
-- KEAMANAN: pengantin tidak punya akun. Semua lewat catin_data / catin_ubah; acaranya dicari dari token, tidak pernah dari kiriman HP.
-- PIN salah dijawab lewat nilai balik, bukan exception: exception membatalkan catatan jumlah salahnya.

create table if not exists public.catin_akses (
  event_id uuid primary key references public.events(id) on delete cascade,
  pin_hash text not null,
  salah smallint not null default 0,
  kali_terkunci smallint not null default 0,
  terkunci_sampai timestamptz,
  pesan text check (char_length(pesan) <= 1500),
  pengingat text check (char_length(pengingat) <= 1500)
);
alter table public.catin_akses enable row level security;
revoke all on public.catin_akses from anon, authenticated;

-- Pemilik: buat PIN baru (tampil sekali, tidak bisa dibaca lagi). p_link_baru = true kalau link bocor: link tagihan lama langsung mati.
create or replace function public.catin_pin_buat(p_event uuid, p_link_baru boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_pin text; v_token text; b bytea := extensions.gen_random_bytes(4);
begin
  if not coalesce(public.is_pemilik(), false) then raise exception 'Hanya pemilik yang membuat PIN' using errcode = '42501'; end if;
  if p_link_baru then update pesanan set token = encode(extensions.gen_random_bytes(18), 'hex') where event_id = p_event; end if;
  select token into v_token from pesanan where event_id = p_event and status <> 'batal';
  if v_token is null then raise exception 'Buat pesanan untuk acara ini dulu' using errcode = 'P0002'; end if;
  v_pin := lpad((((get_byte(b, 0) & 127)::bigint * 16777216 + get_byte(b, 1) * 65536 + get_byte(b, 2) * 256 + get_byte(b, 3)) % 10000)::text, 4, '0');
  insert into catin_akses(event_id, pin_hash) values (p_event, extensions.crypt(v_pin, extensions.gen_salt('bf', 8)))
    on conflict (event_id) do update set pin_hash = excluded.pin_hash, salah = 0, kali_terkunci = 0, terkunci_sampai = null;
  insert into undangan_atur(event_id) values (p_event) on conflict do nothing;
  return jsonb_build_object('pin', v_pin, 'token', v_token);
end $$;

-- Token + PIN -> satu acara. Lima kali salah: terkunci 15 menit, lalu dua kali lipat tiap terkunci lagi (maks. 1 hari).
create or replace function public.catin__cek(p_token text, p_pin text, out acara uuid, out tolak jsonb)
language plpgsql volatile security definer set search_path = public as $$
declare a catin_akses; v_event uuid;
begin
  select event_id into v_event from pesanan where char_length(coalesce(p_token, '')) = 36 and token = p_token and status <> 'batal';
  if v_event is null then tolak := '{"ok":false,"alasan":"link"}'; return; end if;
  select * into a from catin_akses where event_id = v_event for update;  -- tebakan bersamaan diperiksa bergiliran
  if a.event_id is null then tolak := '{"ok":false,"alasan":"belum"}'; return; end if;
  if a.terkunci_sampai > now() then tolak := jsonb_build_object('ok', false, 'alasan', 'terkunci', 'sampai', a.terkunci_sampai); return; end if;
  if coalesce(p_pin, '') ~ '^[0-9]{4}$' and extensions.crypt(p_pin, a.pin_hash) = a.pin_hash then
    if a.salah > 0 or a.kali_terkunci > 0 then update catin_akses set salah = 0, kali_terkunci = 0, terkunci_sampai = null where event_id = v_event; end if;
    acara := v_event; return;
  end if;
  if a.salah >= 4 then
    update catin_akses set salah = 0, kali_terkunci = least(kali_terkunci + 1, 10), terkunci_sampai = now() + least(interval '15 minutes' * power(2, kali_terkunci), interval '1 day')
      where event_id = v_event returning terkunci_sampai into a.terkunci_sampai;
    tolak := jsonb_build_object('ok', false, 'alasan', 'terkunci', 'sampai', a.terkunci_sampai); return;
  end if;
  update catin_akses set salah = salah + 1 where event_id = v_event;
  tolak := jsonb_build_object('ok', false, 'alasan', 'pin', 'sisa', 4 - a.salah);
end $$;

-- Daftar tamu boleh diubah sampai H-1 hari terakhir acara (akad dan resepsi bisa beda hari).
create or replace function public.catin__tutup(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select greatest(p.tanggal_acara::text, (select max(left(x->>'start', 10)) from jsonb_array_elements(case when jsonb_typeof(e.config->'schedule') = 'array' then e.config->'schedule' else '[]' end) x
      where x->>'start' ~ '^\d{4}-\d{2}-\d{2}')) <= (now() at time zone 'Asia/Makassar')::date::text
  from events e join pesanan p on p.event_id = e.id where e.id = p_event;
$$;

create or replace function public.catin__isi(p_event uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ok', true, 'slug', e.slug, 'style', e.style, 'names', e.config->'names', 'mode', u.mode, 'tutup', public.catin__tutup(e.id),
    'pesan', a.pesan, 'pengingat', a.pengingat,
    -- jadwal yang dilihat tiap pilihan; dihitung dengan aturan yang sama dengan undangan
    'jadwal', (select jsonb_object_agg(k.acara, coalesce((select jsonb_agg(jsonb_build_object('title', s->'title', 'start', s->'start')) from jsonb_array_elements(
        case when jsonb_typeof(e.config->'schedule') = 'array' then public.jadwal_untuk(e.config, k.grp)->'schedule' else '[]' end) s), '[]'))
      from (values ('akad', 'akad'), ('resepsi', 'teman'), ('keduanya', 'keluarga')) k(acara, grp)),
    'tamu', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'nama', g.name, 'hp', g.phone, 'kode', g.code, 'orang', g.max_pax,
        'acara', case lower(btrim(g.grp)) when 'akad' then 'akad' when 'teman' then 'resepsi' when 'keluarga' then 'keduanya' end,
        'terkirim', g.sent_at, 'batas', coalesce(t.batas_hp, 2), 'link_baru', coalesce(t.link_baru, false), 'diingatkan', t.diingatkan,
        'dibuka', (select count(*) from tamu_hp h where h.guest_id = g.id and h.status = 'masuk'),
        'hadir', r.attend, 'datang', r.people) order by g.name)
      from guests g left join tamu_atur t on t.guest_id = g.id left join rsvps r on r.guest_id = g.id where g.event_id = e.id), '[]'),
    'izin', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'tamu', g.id, 'siapa', h.siapa) order by h.pertama)
      from tamu_hp h join guests g on g.id = h.guest_id where g.event_id = e.id and h.status = 'menunggu'), '[]'))
  from events e join undangan_atur u on u.event_id = e.id join catin_akses a on a.event_id = e.id where e.id = p_event;
$$;

create or replace function public.catin_data(p_token text, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.catin__cek(p_token, p_pin);
  return coalesce(c.tolak, public.catin__isi(c.acara));
end $$;

-- Halaman tagihan: tampilkan tautan ke daftar tamu hanya kalau PIN sudah dibuat. Tidak memeriksa PIN, jadi tidak menghitung salah.
create or replace function public.catin_ada(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from pesanan p join catin_akses a on a.event_id = p.event_id where char_length(p_token) = 36 and p.token = p_token and p.status <> 'batal');
$$;

-- Satu pintu untuk semua ubahan; hanya kunci yang disebut di sini yang dibaca. Tamu acara lain = "tidak ditemukan".
create or replace function public.catin_ubah(p_token text, p_pin text, p_aksi text, p_isi jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c record; g guests; h tamu_hp; x jsonb; v_nama text; v_hp text; v_grp text; v_orang int; v_batas int; v_id uuid; v_code text;
begin
  select * into c from public.catin__cek(p_token, p_pin);
  if c.tolak is not null then return c.tolak; end if;
  if jsonb_typeof(p_isi) is distinct from 'object' or octet_length(p_isi::text) > 100000 then raise exception 'Isian tidak terbaca. Muat ulang halaman.' using errcode = '22023'; end if;
  perform set_config('kenari.oleh', 'pengantin', true);  -- riwayat: "diubah pengantin"

  if p_aksi in ('tambah', 'ubah', 'hapus') and coalesce(public.catin__tutup(c.acara), true) then
    raise exception 'Daftar tamu sudah ditutup karena acaranya hari ini. Kabari kami lewat WhatsApp.' using errcode = 'P0001';
  end if;
  if p_aksi in ('tambah', 'ubah') then
    v_grp := case p_isi->>'acara' when 'akad' then 'akad' when 'resepsi' then 'teman' when 'keduanya' then 'keluarga' end;
    if p_isi ? 'acara' and v_grp is null then raise exception 'Pilih akad, resepsi, atau keduanya.' using errcode = '22023'; end if;
    v_orang := (substring(p_isi->>'orang' from '^\d{1,3}$'))::int; v_batas := (substring(p_isi->>'batas' from '^\d{1,3}$'))::int;
    if (p_isi ? 'orang' and coalesce(v_orang, 0) not between 1 and 20) or (p_isi ? 'batas' and coalesce(v_batas, 0) not between 1 and 10) then
      raise exception 'Jumlah orang 1 sampai 20, jumlah HP 1 sampai 10.' using errcode = '22023';
    end if;
  end if;

  if p_aksi = 'tambah' then
    if jsonb_typeof(p_isi->'tamu') is distinct from 'array' or jsonb_array_length(p_isi->'tamu') not between 1 and 300 then
      raise exception 'Masukkan 1 sampai 300 nama sekali kirim.' using errcode = '22023';
    end if;
    if (select count(*) from guests where event_id = c.acara) + jsonb_array_length(p_isi->'tamu') > 5000 then raise exception 'Daftar tamu sudah penuh.' using errcode = 'P0001'; end if;
    for x in select * from jsonb_array_elements(p_isi->'tamu') loop
      v_nama := btrim(regexp_replace(coalesce(x->>'nama', ''), '[[:cntrl:][:space:]]+', ' ', 'g')); v_hp := public.pintu_hp(x->>'hp');
      if char_length(v_nama) not between 2 and 60 then raise exception 'Nama tamu 2 sampai 60 huruf: %', left(v_nama, 40) using errcode = '22023'; end if;
      if coalesce(x->>'hp', '') <> '' and v_hp is null then raise exception 'Nomor WhatsApp belum benar: %', v_nama using errcode = '22023'; end if;
      continue when exists (select 1 from guests where event_id = c.acara and lower(name) = lower(v_nama));  -- kirim dua kali = tetap satu
      insert into guests(event_id, code, name, grp, max_pax, phone) values (c.acara, substr(md5(gen_random_uuid()::text), 1, 12), v_nama, v_grp, coalesce(v_orang, 2), v_hp);
    end loop;

  elsif p_aksi in ('ubah', 'hapus', 'terkirim', 'ingatkan', 'ganti_hp', 'ganti_link') then
    begin v_id := (p_isi->>'id')::uuid; exception when others then v_id := null; end;
    select * into g from guests where id = v_id and event_id = c.acara for no key update;
    if g.id is null then raise exception 'Tamu tidak ditemukan. Muat ulang halaman.' using errcode = 'P0002'; end if;
    if p_aksi <> 'hapus' then insert into tamu_atur(guest_id) values (g.id) on conflict do nothing; end if;
    if p_aksi = 'ubah' then
      v_nama := btrim(regexp_replace(coalesce(p_isi->>'nama', ''), '[[:cntrl:][:space:]]+', ' ', 'g')); v_hp := public.pintu_hp(p_isi->>'hp');
      if char_length(v_nama) not between 2 and 60 then raise exception 'Nama tamu 2 sampai 60 huruf.' using errcode = '22023'; end if;
      if coalesce(p_isi->>'hp', '') <> '' and v_hp is null then raise exception 'Nomor WhatsApp belum benar.' using errcode = '22023'; end if;
      if exists (select 1 from guests where event_id = c.acara and id <> g.id and lower(name) = lower(v_nama)) then raise exception '% sudah ada di daftar.', v_nama using errcode = '23505'; end if;
      update guests set name = v_nama, phone = v_hp, grp = coalesce(v_grp, grp), max_pax = coalesce(v_orang, max_pax) where id = g.id;
      update tamu_atur set batas_hp = coalesce(v_batas, batas_hp) where guest_id = g.id;
    elsif p_aksi = 'hapus' then delete from guests where id = g.id;
    elsif p_aksi = 'terkirim' then
      update guests set sent_at = case when p_isi->>'batal' = 'true' then null else now() end where id = g.id;
      update tamu_atur set link_baru = false where guest_id = g.id;
    elsif p_aksi = 'ingatkan' then update tamu_atur set diingatkan = case when p_isi->>'batal' = 'true' then null else now() end where guest_id = g.id;
    elsif p_aksi = 'ganti_hp' then update tamu_hp set status = 'dikeluarkan' where guest_id = g.id;
    else
      loop
        v_code := substr(md5(gen_random_uuid()::text), 1, 12);
        exit when not exists (select 1 from guests where event_id = c.acara and code = v_code);
      end loop;
      update guests set code = v_code where id = g.id;
      delete from tamu_hp where guest_id = g.id;
      update tamu_atur set link_baru = true where guest_id = g.id;
    end if;

  elsif p_aksi in ('izinkan', 'tolak') then
    begin v_id := (p_isi->>'id')::uuid; exception when others then v_id := null; end;
    select t.* into h from tamu_hp t join guests y on y.id = t.guest_id where t.id = v_id and y.event_id = c.acara and t.status = 'menunggu';
    if h.id is null then raise exception 'Permintaan ini sudah dijawab. Muat ulang halaman.' using errcode = 'P0002'; end if;
    update tamu_hp set status = case p_aksi when 'izinkan' then 'masuk' else 'ditolak' end where id = h.id;  -- izin hanya untuk HP ini

  elsif p_aksi = 'mode' then
    if coalesce(p_isi->>'mode', '') not in ('pantau', 'kunci') then raise exception 'Pilih Pantau atau Kunci.' using errcode = '22023'; end if;
    update undangan_atur set mode = p_isi->>'mode' where event_id = c.acara;
  elsif p_aksi = 'pesan' then
    if exists (select 1 from unnest(array[p_isi->>'pesan', p_isi->>'pengingat']) t where t is not null and (char_length(t) > 1500 or position('{link}' in t) = 0)) then
      raise exception 'Pesan maksimal 1500 huruf dan harus berisi {link}.' using errcode = '22023';
    end if;
    update catin_akses set pesan = coalesce(p_isi->>'pesan', pesan), pengingat = coalesce(p_isi->>'pengingat', pengingat) where event_id = c.acara;
  else raise exception 'Perintah tidak dikenali' using errcode = '22023';
  end if;
  return public.catin__isi(c.acara);
end $$;

revoke all on function public.catin__cek(text, text), public.catin__tutup(uuid), public.catin__isi(uuid), public.catin_pin_buat(uuid, boolean),
  public.catin_ada(text), public.catin_data(text, text), public.catin_ubah(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.catin_pin_buat(uuid, boolean) to authenticated;
grant execute on function public.catin_ada(text), public.catin_data(text, text), public.catin_ubah(text, text, text, jsonb) to anon, authenticated;
