// Uji database Layar Acara (remote layar + undian doorprize). PGlite lokal, TIDAK pernah ke database asli.
// Jalankan dari akar repo setelah `python supabase/gabung.py`:  node produk/layar-acara/supabase/uji-layar-db.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const proj = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\/]$/, '');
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
  grant usage on schema storage to anon, authenticated, service_role; grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;`);
await db.exec(readFileSync(`${proj}/supabase/JALANKAN-DI-USAHA.sql`, 'utf8'));

const O = '00000000-0000-4000-8000-0000000000a1', X = '00000000-0000-4000-8000-0000000000d4';
await db.exec(`insert into auth.users(id, email) values ('${O}', 'pemilik@contoh.test'), ('${X}', 'orang@contoh.test'); insert into kenari.pemilik(user_id) values ('${O}');`);
const A = (await db.query(`insert into kenari.events(slug, style, config, status, owner) values ('acara-a', 'jawa', '{"names":["Rina","Budi"]}', 'live', '${O}') returning id`)).rows[0].id;
const B = (await db.query(`insert into kenari.events(slug, style, config, status, owner) values ('acara-b', 'jawa', '{"names":["Ani","Dodi"]}', 'live', '${O}') returning id`)).rows[0].id;

const sebagai = async (uid, q, p) => {
  await db.exec(uid ? `set role authenticated; set request.jwt.claim.sub = '${uid}'` : 'set role anon');
  try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
};
const satu = async (uid, q, p) => Object.values((await sebagai(uid, q, p))[0])[0];
const tolak = (p, re) => assert.rejects(p, re);
const KRU = await satu(O, `select kenari.device_new('acara-a', 'Remote layar')`);            // kode perangkat umum
const DIGI = await satu(O, `select kenari.device_new('acara-a', 'QR meja', 'qr-digicam')`); // kode QR digicam (dibagikan ke tamu)
const KRU_B = await satu(O, `select kenari.device_new('acara-b', 'Remote B')`);
const uuid = () => crypto.randomUUID();
const perintah = (kode, peran, mode, versi = null, cmd = uuid(), slug = 'acara-a') =>
  satu(null, `select kenari.layar_perintah($1, $2, $3, $4, $5, $6)`, [slug, kode, peran, mode, versi, cmd]);
const baca = (slug = 'acara-a') => satu(null, `select kenari.layar_baca($1)`, [slug]);

// ---------- L2: keadaan layar + remote kru ----------
assert.deepEqual((await baca()).keadaan, [], 'awal: belum ada perintah, layar memakai mode bawaan');
await tolak(perintah('salah123', 'utama', 'kuis'), /kode kru/i);
await tolak(perintah(null, 'utama', 'kuis'), /kode kru/i);
await tolak(perintah(DIGI, 'utama', 'kuis'), /kode kru/i);           // kode QR tamu tidak bisa mengendalikan layar
await tolak(perintah(KRU_B, 'utama', 'kuis'), /kode kru/i);          // kode acara lain
let s = await perintah(KRU, 'utama', 'kuis');
assert.deepEqual(s.keadaan.map((k) => [k.peran, k.mode, k.versi]), [['utama', 'kuis', 1]]);
const cmd = uuid();
await perintah(KRU, 'utama', 'digicam', 1, cmd);
s = await perintah(KRU, 'utama', 'digicam', 1, cmd);                  // ketuk ganda: perintah yang sama tidak dihitung dua kali
assert.equal(s.keadaan.find((k) => k.peran === 'utama').versi, 2);
s = await perintah(KRU, 'utama', 'diam', 1);                          // perintah dari keadaan lama (dua kru menekan bersamaan)
assert.equal(s.konflik, true, 'versi lama ditandai bentrok');
assert.equal(s.keadaan.find((k) => k.peran === 'utama').mode, 'digicam', 'versi lama tidak menimpa');
await perintah(KRU, 'depan', 'bukutamu');
s = await perintah(KRU, 'semua', 'diam');                             // layar tenang / ambil alih semua
assert.deepEqual(s.keadaan.map((k) => [k.peran, k.mode]).sort(), [['depan', 'diam'], ['utama', 'diam']]);
await tolak(perintah(KRU, 'dapur', 'diam'), /peran/i);
await tolak(perintah(KRU, 'utama', '<script>'), /mode/i);
assert.deepEqual((await baca('acara-b')).keadaan, [], 'acara lain tidak tersentuh');
assert.equal(await baca('tidak-ada'), null, 'acara tidak ada / belum live = kosong');
console.log('OK L2: kode kru wajib, kode tamu & acara lain ditolak, anti ketuk ganda, anti bentrok, layar tenang semua');

// ---------- L5: undian doorprize ----------
const undi = (hadiah = 'Kipas angin', kode = KRU) => satu(null, `select kenari.undian_tarik($1, $2, $3)`, ['acara-a', kode, hadiah]);
await tolak(undi(), /belum ada tamu/i);
const tamu = (await db.query(`insert into kenari.guests(event_id, code, name) values ($1, 'tamu01', 'Pak Joko'), ($1, 'tamu02', 'Bu Sari'), ($1, 'tamu03', 'Mas Andi') returning id, name`, [A])).rows;
await db.query(`insert into kenari.guestbook_checkins(event_id, guest_id) values ($1, $2), ($1, $3)`, [A, tamu[0].id, tamu[1].id]); // Mas Andi tidak hadir
await tolak(undi('Kipas', DIGI), /kode kru/i);
const m1 = await undi('Kipas angin'), m2 = await undi('Rice cooker');
assert.notEqual(m1.nama, m2.nama, 'pemenang tidak terpilih dua kali');
assert.ok(['Pak Joko', 'Bu Sari'].includes(m1.nama) && ['Pak Joko', 'Bu Sari'].includes(m2.nama), 'hanya tamu yang sudah check-in');
assert.equal(m2.sisa, 0);
await tolak(undi(), /habis|belum ada tamu/i);
let b = await baca();
assert.equal(b.undian.nama, m2.nama, 'layar menampilkan pemenang terakhir');
assert.equal(b.undian.hadiah, 'Rice cooker');
await satu(null, `select kenari.undian_batal($1, $2, $3)`, ['acara-a', KRU, m2.id]);   // pemenang tidak di tempat
b = await baca();
assert.equal(b.undian?.nama, m1.nama, 'yang dibatalkan tidak tampil lagi');
await tolak(satu(null, `select kenari.undian_batal($1, $2, $3)`, ['acara-a', KRU_B, m1.id]), /kode kru|tidak ditemukan/i);
await tolak(satu(null, `select kenari.undian_tarik($1, $2, $3)`, ['acara-a', KRU, 'x'.repeat(200)]), /hadiah/i);
// catatan undian untuk pemilik (diunduh), bukan untuk orang lain
const log = await sebagai(O, `select * from kenari.undian_catatan($1)`, [A]);
assert.equal(log.length, 2);
assert.ok(log.some((r) => r.batal));
await tolak(sebagai(X, `select * from kenari.undian_catatan($1)`, [A]), /hanya pemilik|tidak boleh/i);
// tabel tidak terbaca langsung
for (const t of ['layar_keadaan', 'layar_perintah_lihat', 'layar_undian'])
  assert.equal(await sebagai(null, `select count(*)::int n from kenari.${t}`).then((r) => r[0].n, () => 0), 0, `anon membaca kenari.${t}`);
console.log('OK L5: hanya tamu check-in, tanpa pemenang ganda, batal tetap keluar dari kolam, catatan hanya pemilik');
// ---- angka hidup: hanya jumlah, tanpa nama; yang disembunyikan/dihapus tidak dihitung; acara lain tidak ikut ----
const angka = async (slug = 'acara-a') => (await sebagai(null, `select kenari.layar_angka($1) a`, [slug]))[0].a;
const n0 = await angka();
assert.deepEqual(Object.keys(n0).sort(), ['foto', 'hadir', 'ucapan'], 'hanya tiga angka, tanpa nama');
await db.exec(`insert into kenari.guestbook_checkins(event_id, nama, pax) values ('${A}', 'Tamu Satu', 2), ('${A}', 'Tamu Dua', 1), ('${B}', 'Tamu B', 5);
  insert into kenari.wishes(event_id, name, body, hidden) values ('${A}', 'X', 'Selamat', false), ('${A}', 'Y', 'jelek', true), ('${B}', 'Z', 'hai', false);
  insert into kenari.guestbook_entries(event_id, guest, r2_key, hidden, kind) values ('${A}', 'G', 'events/acara-a/buku-tamu-digital/2027-06-06/k1.jpg', false, 'polaroid'), ('${A}', 'H', 'events/acara-a/buku-tamu-digital/2027-06-06/k2.jpg', true, 'gambar');
  insert into kenari.digicam_photos(id, event_id, guest_session, r2_key, hidden) values (gen_random_uuid(), '${A}', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'd1', false), (gen_random_uuid(), '${A}', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'd2', true), (gen_random_uuid(), '${B}', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'd3', false);
  insert into kenari.digicam_photos(id, event_id, guest_session, r2_key, approved) values (gen_random_uuid(), '${A}', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'd5', false);
  insert into kenari.digicam_photos(id, event_id, guest_session, r2_key, hidden, delete_requested_at) values (gen_random_uuid(), '${A}', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'd4', false, now());
  insert into kenari.booth_photos(id, event_id, r2_key, kind, layout, share_hash, taken_at) values (gen_random_uuid(), '${A}', 'b1', 'foto', 'strip', 'h1', now()), (gen_random_uuid(), '${A}', 'v1', 'video', 'strip', 'h2', now());
  insert into kenari.booth_photos(id, event_id, r2_key, kind, layout, share_hash, taken_at, status) values (gen_random_uuid(), '${A}', 'b2', 'foto', 'strip', 'h3', now(), 'disembunyikan');`);
const n1 = await angka();
assert.equal(n1.hadir - n0.hadir, 3, 'hadir = jumlah orang (pax)');
assert.equal(n1.ucapan - n0.ucapan, 2, 'ucapan tersembunyi tidak dihitung');
assert.equal(n1.foto - n0.foto, 2, 'foto tersembunyi / belum disetujui / minta dihapus / video tidak dihitung');
await db.exec(`update kenari.events set status = 'draft' where id = '${B}'`);
assert.equal(await angka('acara-b'), null, 'acara belum live = null');
assert.equal(await angka('tidak-ada'), null);
console.log('OK angka hidup: hanya jumlah, saringan sembunyi/hapus, acara lain terpisah');
console.log('uji-layar-db: semua lolos');
