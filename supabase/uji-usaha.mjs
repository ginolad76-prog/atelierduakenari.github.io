// Uji project bersama "Usaha Koi & Kenari" (PGlite, tanpa internet, tidak pernah ke database asli):
// 1) JALANKAN-DI-USAHA.sql dijalankan dua kali di database yang sudah berisi tiruan Tjap Dua Koi;
//    semua milik Koi (tabel, kolom, fungsi, policy, trigger, index, bucket, hak akses, isi) harus sama persis.
// 2) Akun baru (mis. member Kolam) tidak pernah jadi pemilik Kenari dan tidak bisa membaca data Kenari.
// 3) Seluruh supabase/uji.mjs diulang terhadap schema kenari (seperti PostgREST dengan header Accept-Profile: kenari).
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const proj = fileURLToPath(new URL('..', import.meta.url)).replace(/[\/]$/, '');
const pg = `${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist`;
const { PGlite } = await import(pathToFileURL(`${pg}/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${pg}/contrib/pgcrypto.js`).href);
const bundel = readFileSync(`${proj}/supabase/JALANKAN-DI-USAHA.sql`, 'utf8');

// Storage tiruan secukupnya (Cek Barang Kenari memeriksa storage.objects di dalam fungsinya).
const STORAGE = `create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;`;
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
await db.exec(STORAGE);
await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;`);

// Tiruan Tjap Dua Koi: persis nama-nama yang juga dipakai Kenari (Cek Barang) + trigger daftar member Kolam.
await db.exec(`
  create table public.cb_tas (id uuid primary key default gen_random_uuid(), nama text not null);
  create table public.cb_barang (id uuid primary key default gen_random_uuid(), tas uuid references public.cb_tas(id), nama text);
  create table public.cb_jadwal (id uuid primary key default gen_random_uuid(), nama text);
  create table public.cb_cek (id uuid primary key default gen_random_uuid(), tas uuid);
  create table public.cb_cek_baris (id uuid primary key default gen_random_uuid(), cek uuid);
  create index cb_barang_tas on public.cb_barang(tas);
  alter table public.cb_tas enable row level security;
  create policy cb_staf on public.cb_tas for all to authenticated using (false);
  create function public.cb_data() returns jsonb language sql as $$ select '{"koi":true}'::jsonb $$;
  create function public.cb_mulai() returns jsonb language sql as $$ select '{"koi":true}'::jsonb $$;
  create function public.cb_kirim(p_cek jsonb) returns jsonb language sql as $$ select '{"koi":true}'::jsonb $$;
  create function public.cb_ringkas(p_tanggal date) returns jsonb language sql as $$ select '{"koi":true}'::jsonb $$;
  create function public.cb__foto_ok(p_path text, p_cek uuid) returns boolean language sql as $$ select true $$;
  create table public.kk_members (user_id uuid primary key, phone text);
  create function public.kk_on_signup() returns trigger language plpgsql security definer set search_path = public as $$
  begin
    if new.email like '%@member.tjapduakoi.id' then insert into kk_members(user_id, phone) values (new.id, split_part(new.email, '@', 1)); end if;
    return new;
  end $$;
  create trigger kk_on_signup after insert on auth.users for each row execute function public.kk_on_signup();
  insert into public.cb_tas(nama) values ('Tas Koi 1'), ('Tas Koi 2');
  insert into storage.buckets(id, name, public) values ('cek-barang', 'cek-barang', false), ('booth', 'booth', false);
  create policy cb_unggah on storage.objects for insert to authenticated with check (bucket_id = 'cek-barang' and public.cb__foto_ok(name, null));
  create policy cb_lihat on storage.objects for select to authenticated using (bucket_id = 'cek-barang');
`);

const potret = async () => { const p = (await db.query(`select json_build_object(
  'kelas', (select json_agg(n.nspname||'.'||c.relname||':'||c.relkind::text||':'||c.relrowsecurity::text||':'||coalesce(array_to_string(c.relacl, ','), '') order by 1)
            from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public', 'storage', 'auth', 'extensions')),
  'kolom', (select json_agg(table_schema||'.'||table_name||'.'||column_name||':'||data_type||':'||coalesce(column_default, '') order by 1)
            from information_schema.columns where table_schema in ('public', 'storage', 'auth')),
  'fungsi', (select json_agg(n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||'):'||md5(p.prosrc)||':'
            ||coalesce(array_to_string(p.proconfig, ','), '')||':'||coalesce(array_to_string(p.proacl, ','), '') order by 1)
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'storage', 'auth')),
  'policy', (select json_agg(schemaname||'.'||tablename||'.'||policyname||':'||coalesce(qual, '')||':'||coalesce(with_check, '')||':'||array_to_string(roles, ',') order by 1)
            from pg_policies where schemaname in ('public', 'auth') or (schemaname = 'storage' and policyname !~ '^(kenari_|undangan_pemilik_)')),
  'trigger', (select json_agg(c.relname||'.'||t.tgname||':'||t.tgfoid::regproc::text order by 1)
            from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname <> 'kenari'),
  'bucket', (select json_agg(b order by b.id) from storage.buckets b where b.id not in ('undangan', 'kenari-cek-barang')),
  'hak_bawaan', (select json_agg(defaclrole::regrole::text||':'||defaclnamespace::text||':'||defaclobjtype::text||':'||array_to_string(defaclacl, ',') order by 1)
            from pg_default_acl where defaclnamespace is distinct from to_regnamespace('kenari')::oid),
  'skema', (select json_agg(nspname order by 1) from pg_namespace where nspname not like 'pg\\_%' and nspname not in ('information_schema', 'kenari')),
  'isi_koi', (select json_agg(t order by t.nama) from public.cb_tas t)
) p`)).rows[0].p;
  for (const v of Object.values(p)) if (Array.isArray(v) && typeof v[0] === 'string') v.sort(); // json_agg tanpa urutan pasti
  return p; };

const sebelum = await potret(), spAwal = (await db.query(`show search_path`)).rows[0].search_path;
await db.exec(bundel);
await db.exec(bundel); // aman diulang
assert.deepEqual(await potret(), sebelum, 'milik Tjap Dua Koi berubah');
assert.equal((await db.query(`show search_path`)).rows[0].search_path, spAwal, 'search_path kembali seperti semula setelah skrip');
console.log('OK: bundel kenari dua kali; tabel, fungsi, policy, trigger, index, bucket, hak akses, dan isi Tjap Dua Koi tidak berubah');

const anon = async (q, p) => { await db.exec('set role anon'); try { return await db.query(q, p); } finally { await db.exec('reset role'); } };
const sebagai = async (uid, q, p) => { await db.exec(`set role authenticated; set request.jwt.claim.sub = '${uid}'`); try { return await db.query(q, p); } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const n = async (q) => (await db.query(q)).rows[0].n;
const M = '33333333-3333-3333-3333-333333333333';
assert.deepEqual((await db.query(`select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal`)).rows.map((r) => r.tgname), ['kk_on_signup']);
await db.query(`insert into auth.users(id, email) values ($1, '6281234567890@member.tjapduakoi.id')`, [M]); // member Kolam daftar
assert.equal(await n(`select count(*)::int n from public.kk_members`), 1, 'trigger Koi tetap jalan');
assert.equal(await n(`select count(*)::int n from kenari.pemilik`), 0, 'akun baru tidak jadi pemilik Kenari');
assert.equal((await sebagai(M, `select kenari.klaim_pemilik_pertama() ok`)).rows[0].ok, false, 'klaim pemilik ditutup, walau belum ada pemilik');
assert.equal(await n(`select count(*)::int n from kenari.pemilik`), 0);
await assert.rejects(sebagai(M, `insert into kenari.events(slug, style, config) values ('curang', 'jawa', '{}')`), /row-level security/);
assert.equal((await sebagai(M, `select count(*)::int n from kenari.guests`)).rows[0].n, 0, 'member tidak melihat tamu Kenari');
await assert.rejects(anon(`select * from kenari.guests`), /permission denied/);
await assert.rejects(anon(`select * from kenari.cb_tas`), /permission denied/);
const pol = (await db.query(`select policyname p from pg_policies where schemaname = 'storage' order by 1`)).rows.map((r) => r.p);
assert.deepEqual(pol, ['cb_lihat', 'cb_unggah', 'kenari_cb_lihat', 'kenari_cb_unggah', 'undangan_pemilik_hapus', 'undangan_pemilik_lihat', 'undangan_pemilik_tulis', 'undangan_pemilik_ubah', 'undangan_pemilik_website']);
assert.deepEqual((await db.query(`select id from storage.buckets order by 1`)).rows.map((r) => r.id), ['booth', 'cek-barang', 'kenari-cek-barang', 'undangan']);
// gambar website: hanya pemilik, hanya folder _website, hanya .jpg
const unggah = (n) => `insert into storage.objects(bucket_id, name) values ('undangan', '${n}')`;
await assert.rejects(anon(unggah('_website/gambar-0a1b2c3d.jpg')), /row-level security|permission denied/);
await assert.rejects(sebagai(M, unggah('_website/gambar-0a1b2c3d.jpg')), /row-level security/, 'bukan pemilik tidak bisa mengunggah gambar website');
const hak = async (q) => (await db.query(`select ${q} ok`)).rows[0].ok;
assert.equal(await hak(`has_table_privilege('service_role', 'kenari.events', 'SELECT')`), true, 'r2-sign (service role) membaca events');
assert.equal(await hak(`has_table_privilege('service_role', 'kenari.pemilik', 'SELECT')`), true);
for (const f of (await db.query(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace = 'kenari'::regnamespace and p.proname in ('device_event', 'gb_event_by_key', 'audio_jauh_tiket_baru')`)).rows)
  assert.equal(await hak(`has_function_privilege('service_role', '${f.f}', 'EXECUTE')`), true, `service role boleh ${f.f}`);
const tanpaSp = (await db.query(`select p.proname from pg_proc p where p.pronamespace = 'kenari'::regnamespace and p.prosecdef and p.proconfig is null`)).rows;
assert.deepEqual(tanpaSp, [], 'fungsi security definer wajib punya search_path');
// KEAMANAN: di project bersama "authenticated" juga berarti member Kolam (siapa pun bisa daftar). Setiap tabel kenari wajib RLS,
// dan akun bukan pemilik maupun anon tidak boleh melihat satu baris pun (acara contoh & draf Cek Barang sudah terisi).
const tabel = (await db.query(`select c.relname t, c.relrowsecurity rls from pg_class c where c.relnamespace = 'kenari'::regnamespace and c.relkind in ('r', 'p') order by 1`)).rows;
assert.deepEqual(tabel.filter((x) => !x.rls).map((x) => x.t), [], 'tabel kenari tanpa RLS');
assert.ok(await n(`select count(*)::int n from kenari.events`) > 0 && await n(`select count(*)::int n from kenari.guests`) > 0, 'ada data contoh untuk diuji');
for (const { t } of tabel) {
  assert.equal((await sebagai(M, `select count(*)::int n from kenari.${t}`).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n, 0, `member Kolam melihat kenari.${t}`);
  assert.equal((await anon(`select count(*)::int n from kenari.${t}`).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n, 0, `anon melihat kenari.${t}`);
}
console.log(`OK: ${tabel.length} tabel kenari ber-RLS; member Kolam & anon melihat 0 baris di semuanya`);
console.log('OK: member Kolam bukan pemilik Kenari, klaim ditutup, anon & akun lain tidak membaca data Kenari; bucket/policy Cek Barang terpisah; service role siap untuk r2-sign');

// 3) Uji lama Kenari, diulang di schema kenari (project bersama).
let src = readFileSync(`${proj}/supabase/uji.mjs`, 'utf8').replace(/\r\n/g, '\n');
const ganti = (a, b) => { assert.ok(src.includes(a), `supabase/uji.mjs berubah, sesuaikan uji-usaha.mjs: ${a.slice(0, 70)}`); src = src.split(a).join(b); };
ganti("const proj = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');", `const proj = ${JSON.stringify(proj)};`);
ganti('`${proj}/supabase/JALANKAN-PERTAMA.sql`', '`${proj}/supabase/JALANKAN-DI-USAHA.sql`');
ganti("await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));",
  "await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8')); await db.exec(" + JSON.stringify(STORAGE) + ");");
ganti('await db.exec(sql); // must be safe to run twice', 'await db.exec(sql); // must be safe to run twice\nawait db.exec(`set search_path to kenari, public, extensions`);');
ganti("assert.deepEqual((await db.query(`select user_id from pemilik`)).rows.map((x) => x.user_id), ['11111111-1111-1111-1111-111111111111']); // only the first sign-up",
  "assert.equal((await db.query(`select count(*)::int n from pemilik`)).rows[0].n, 0); // project bersama: tidak ada pemilik otomatis\n"
  + "await db.query(`insert into pemilik(user_id) values ('11111111-1111-1111-1111-111111111111')`); await db.query(`select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false)`);\n"
  + "await db.query(`update events set owner = '11111111-1111-1111-1111-111111111111' where owner is null`); await db.query(`reset request.jwt.claim.sub`);");
ganti("assert.equal((await sebagai('22222222-2222-2222-2222-222222222222', `select public.klaim_pemilik_pertama() ok`)).rows[0].ok, true);",
  "assert.equal((await sebagai('22222222-2222-2222-2222-222222222222', `select public.klaim_pemilik_pertama() ok`)).rows[0].ok, false); // project bersama: klaim ditutup\n"
  + "assert.equal((await db.query(`select count(*)::int n from pemilik`)).rows[0].n, 0);");
src = src.replace(/\bpublic\./g, 'kenari.');
await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(src));
console.log('OK: seluruh uji.mjs lulus di schema kenari');
