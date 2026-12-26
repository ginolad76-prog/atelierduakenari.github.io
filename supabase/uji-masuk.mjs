// Login pemilik 2 langkah di schema kenari (PGlite, tidak pernah ke database asli): pemilik wajib token aal2 untuk semua data dan fungsi;
// tamu, PIN pengantin, kode kru, kode perangkat, dan service role tidak ikut berubah.
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const proj = fileURLToPath(new URL('..', import.meta.url)).replace(/[\/]$/, '');
const pg = `${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist`;
const { PGlite } = await import(pathToFileURL(`${pg}/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${pg}/contrib/pgcrypto.js`).href);
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
await db.exec(`create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  create schema extensions; create extension pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;`);
await db.exec(readFileSync(`${proj}/supabase/JALANKAN-DI-USAHA.sql`, 'utf8'));
await db.exec('set search_path to kenari, public, extensions');

const P = '11111111-1111-1111-1111-111111111111', STAF = '22222222-2222-2222-2222-222222222222', KUAT = '33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users(id, email) values ('${P}', 'p@x'), ('${STAF}', 's@x'), ('${KUAT}', 'k@x');
  insert into kenari.pemilik(user_id) values ('${P}');
  update kenari.events set owner = '${P}';
  insert into kenari.staf(user_id, nama, peran) values ('${STAF}', 'S', 'manajer'), ('${KUAT}', 'K', 'manajer');
  update kenari.staf set uang_nyala = true;
  insert into auth.mfa_factors(user_id, status) values ('${P}', 'verified'), ('${KUAT}', 'verified'), ('${STAF}', 'unverified');
  insert into storage.objects(bucket_id, name) select 'undangan', slug || '/foto.jpg' from kenari.events`);
const sebagai = async (uid, aal, q, p) => {
  await db.exec(`begin; set local role authenticated; set local request.jwt.claim.sub = '${uid}'; set local request.jwt.claim.aal = '${aal}'`);
  try { return (await db.query(q, p)).rows; } finally { await db.exec('rollback'); } // tiap panggilan dibatalkan: uji tidak saling memengaruhi
};
const nilai = async (...a) => Object.values((await sebagai(...a))[0] ?? {})[0];
const EV = (await db.query(`select id, slug from kenari.events order by slug limit 1`)).rows[0];
const isi = async (q) => (await db.query(q)).rows[0].id;
const WISH = await isi(`insert into kenari.wishes(event_id, name, body) values ('${EV.id}', 'A', 'Selamat') returning id`);
const POS = await isi(`insert into kenari.event_devices(event_id, label, code_hash) values ('${EV.id}', 'Pos A', extensions.crypt('salah', extensions.gen_salt('bf', 4))) returning id`);
const HP = await isi(`insert into kenari.gb_hp(event_id, pos_id, rahasia, nama) values ('${EV.id}', '${POS}', 'r', 'HP 1') returning id`);
const MINTA = await isi(`insert into kenari.pintu_minta(event_id, name, phone) values ('${EV.id}', 'Budi', '62811100000') returning id`);

test('pemilik tanpa kode: tidak ada satu baris pun yang terbaca atau berubah', async () => {
  assert.equal(await nilai(P, 'aal1', 'select kenari.is_pemilik()'), false);
  assert.equal(await nilai(P, 'aal1', 'select kenari.peran_saya()'), null);
  const tabel = (await db.query(`select relname t from pg_class where relnamespace = 'kenari'::regnamespace and relkind in ('r','p','v') order by 1`)).rows.map((r) => r.t);
  for (const t of tabel.filter((x) => x !== 'pemilik')) // pemilik: hanya baris dirinya sendiri, tanpa data acara
    assert.equal(await nilai(P, 'aal1', `select count(*)::int from kenari.${t}`).catch(() => 0), 0, t);
  assert.deepEqual(await sebagai(P, 'aal1', `update kenari.events set status = 'archived' returning id`), []);
  assert.deepEqual(await sebagai(P, 'aal1', `delete from kenari.guests returning id`), []);
  await assert.rejects(sebagai(P, 'aal1', `insert into kenari.events(slug, style, config) values ('baru', 'jawa', '{}')`), /row-level security/);
  assert.equal(await nilai(P, 'aal1', `select count(*)::int from storage.objects where bucket_id = 'undangan'`), 0, 'berkas undangan');
  await assert.rejects(sebagai(P, 'aal1', `insert into storage.objects(bucket_id, name) values ('undangan', '${EV.slug}/x.jpg')`), /row-level security/);
});

test('pemilik lewat Google: terbuka hanya kalau penjaga Koi mengakui sesinya, dan kembali tertutup tanpa itu', async () => {
  assert.equal(await nilai(P, 'aal1', 'select kenari.is_pemilik()'), false, 'project tanpa kk__kuat');
  await db.exec(`create function public.kk__kuat() returns boolean language sql stable security definer as $$ select auth.uid() = '${P}'::uuid and current_setting('uji.google', true) = 'ya' $$; revoke all on function public.kk__kuat() from public`);
  assert.equal(await nilai(P, 'aal1', 'select kenari.is_pemilik()'), false, 'sesi Google belum tercatat');
  await db.exec(`set uji.google = 'ya'`);
  try {
    assert.equal(await nilai(P, 'aal1', 'select kenari.peran_saya()'), 'pemilik');
    assert.ok(await nilai(P, 'aal1', 'select count(*)::int from kenari.events') > 0);
    for (const q of Object.values(FUNGSI)) await sebagai(P, 'aal1', q);
    assert.ok(!(await nilai(KUAT, 'aal1', 'select kenari.peran_saya()')), 'akun lain tidak ikut terbuka');
    await assert.rejects(sebagai(P, 'aal1', 'select kenari.sesi_google()'), /permission denied/);
  } finally { await db.exec(`reset uji.google; drop function public.kk__kuat()`); }
});
test('pemilik dengan kode: semua kembali seperti biasa', async () => {
  assert.equal(await nilai(P, 'aal2', 'select kenari.is_pemilik()'), true);
  assert.equal(await nilai(P, 'aal2', 'select kenari.peran_saya()'), 'pemilik');
  for (const t of ['events', 'guests', 'wishes', 'event_devices', 'pintu_minta']) assert.ok(await nilai(P, 'aal2', `select count(*)::int from kenari.${t}`) > 0, t);
  assert.ok(await nilai(P, 'aal2', `select count(*)::int from storage.objects where bucket_id = 'undangan'`) > 0);
  assert.equal((await sebagai(P, 'aal2', `insert into kenari.events(slug, style, config, owner) values ('baru', 'jawa', '{}', '${P}') returning slug`)).length, 1);
});

// Fungsi security definer melewati RLS, jadi tiap fungsi pemilik diuji satu per satu: ditolak/kosong tanpa kode, jalan dengan kode.
const FUNGSI = {
  audio_new_listen_key: `select kenari.audio_new_listen_key('${EV.slug}')`, device_new: `select kenari.device_new('${EV.slug}', 'TV', null)`,
  digicam_new_key: `select kenari.digicam_new_key('${EV.slug}')`, guestbook_new_key: `select kenari.guestbook_new_key('${EV.slug}')`,
  vinyl_listen_key_new: `select kenari.vinyl_listen_key_new('${EV.slug}')`, vinyl_lock: `select kenari.vinyl_lock('${EV.slug}', true)`,
  gb_hp_list: `select kenari.gb_hp_list('${EV.slug}')`, gb_hp_atur: `select kenari.gb_hp_atur('${HP}', 'disetujui')`,
  pintu_setujui: `select kenari.pintu_setujui('${MINTA}')`, pintu_tolak: `select kenari.pintu_tolak('${MINTA}')`,
  reply_wish: `select kenari.reply_wish('${WISH}', 'Terima kasih')`, set_delivery_pin: `select kenari.set_delivery_pin('${EV.id}', '123456')`,
  undian_catatan: `select kenari.undian_catatan('${EV.id}')`, klaim_acara_contoh: `select kenari.klaim_acara_contoh()`,
};
for (const [nama, q] of Object.entries(FUNGSI)) test(`fungsi ${nama}`, async () => {
  await assert.rejects(sebagai(P, 'aal1', q), 'tanpa kode harus ditolak');
  await sebagai(P, 'aal2', q);
});
test('acara tanpa pemilik tidak bisa disetujui akun yang belum memasukkan kode', async () => {
  await db.exec(`update kenari.events set owner = null where id = '${EV.id}'`);
  try { for (const u of [P, STAF]) await assert.rejects(sebagai(u, 'aal1', FUNGSI.pintu_setujui)); } finally { await db.exec(`update kenari.events set owner = '${P}' where id = '${EV.id}'`); }
});
test('fungsi yang memang mengembalikan daftar: kosong tanpa kode', async () => {
  await db.exec(`insert into kenari.gb_hapus_r2(event_id, r2_key) values ('${EV.id}', 'x/y.jpg')`);
  assert.deepEqual(await nilai(P, 'aal1', 'select kenari.gb_hapus_r2_ambil()') ?? [], []);
  assert.deepEqual(await nilai(P, 'aal2', 'select kenari.gb_hapus_r2_ambil()'), ['x/y.jpg']);
  await sebagai(P, 'aal1', 'select kenari.gb_bersihkan()').catch(() => {});
  await sebagai(P, 'aal2', 'select kenari.gb_bersihkan()');
  assert.equal((await sebagai(P, 'aal1', 'select * from kenari.gb_capsules_due(366)').catch(() => [])).length, 0);
});
test('tidak ada fungsi security definer yang memeriksa pemilik acara tanpa pintu 2 langkah', async () => {
  const bocor = (await db.query(`select proname from pg_proc where pronamespace = 'kenari'::regnamespace and prosecdef
    and prosrc ~* 'owner\\s*(=|<>|is\\s+(not\\s+)?distinct\\s+from)\\s*auth\\.uid\\(\\)' and proname <> 'klaim_acara_contoh'`)).rows.map((r) => r.proname);
  assert.deepEqual(bocor, []);
});

test('staf: tanpa authenticator tetap masuk; yang sudah memasang wajib kode', async () => {
  assert.equal(await nilai(STAF, 'aal1', 'select kenari.peran_saya()'), 'manajer');
  assert.equal(await nilai(STAF, 'aal1', 'select kenari.boleh_uang()'), true);
  for (const f of ['peran_saya()', 'boleh_uang()', `boleh_acara('${EV.id}')`]) assert.ok(!(await nilai(KUAT, 'aal1', `select kenari.${f}`)), f);
  assert.equal(await nilai(KUAT, 'aal2', 'select kenari.peran_saya()'), 'manajer');
  assert.equal(await nilai(KUAT, 'aal2', 'select kenari.boleh_uang()'), true);
});
test('tamu, kode perangkat, dan service role tidak butuh kode', async () => {
  await db.exec('set role anon');
  try {
    assert.equal((await db.query(`select kenari.get_event('${EV.slug}', null) e`)).rows[0].e.slug ?? EV.slug, EV.slug);
    await db.query(`select kenari.submit_rsvp('${EV.slug}', null, 'Tamu', 'yes', 1)`);
    await db.query(`select kenari.submit_wish('${EV.slug}', null, 'Tamu', 'Bahagia selalu', false, '')`);
  } finally { await db.exec('reset role'); }
  await db.exec(`update kenari.events set status = 'live' where id = '${EV.id}'; set request.jwt.claim.sub = '${P}'`);
  const kode = (await db.query(`select kenari.device_new('${EV.slug}', 'TV', null) k`)).rows[0].k;
  await db.exec(`reset request.jwt.claim.sub; set request.jwt.claim.role = 'service_role'; set role service_role`);
  try {
    assert.ok((await db.query(`select kenari.device_event('${EV.slug}', $1, null) d`, [kode])).rows[0].d, 'kode perangkat');
    await db.query(`select kenari.set_delivery_pin('${EV.id}', '654321')`);
  } finally { await db.exec('reset role'); }
});
