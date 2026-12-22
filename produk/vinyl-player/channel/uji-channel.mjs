// Uji Channel Koi di PGlite (tiruan Supabase, TIDAK menyentuh database asli). Jalankan: node produk/vinyl-player/channel/uji-channel.mjs
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const here = fileURLToPath(new URL('.', import.meta.url));
const repo = fileURLToPath(new URL('../../..', import.meta.url));
// PGlite terpasang di checkout utama (node_modules tidak di-commit); pakai yang ada di repo ini dulu.
const cari = [`${repo}produk/buku-tamu-digital/supabase/tes/node_modules`, `${repo}../tjap-dua-merpati/produk/buku-tamu-digital/supabase/tes/node_modules`].find((p) => existsSync(p));
const { PGlite } = await import(pathToFileURL(`${cari}/@electric-sql/pglite/dist/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${cari}/@electric-sql/pglite/dist/contrib/pgcrypto.js`).href);
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${cari}/../shim.sql`, 'utf8'));
await db.exec(`create extension if not exists pgcrypto;
  create or replace function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
  -- Tiruan Koi (kk_staff) dan Kenari (acara + lagu acara) untuk membuktikan pagar.
  create table public.kk_staff(user_id uuid primary key, role text);
  insert into public.kk_staff values ('11111111-1111-1111-1111-111111111111','pemilik'), ('22222222-2222-2222-2222-222222222222','admin'), ('33333333-3333-3333-3333-333333333333','kru');
  create schema kenari; create table kenari.events(id uuid primary key, slug text);
  insert into kenari.events values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','budi-ani');`);
const sql = readFileSync(`${here}channel.sql`, 'utf8');
await db.exec(sql); await db.exec(sql); // aman dua kali

const sebagai = async (uid, q, p) => {
  await db.exec(uid ? `set role authenticated; set request.jwt.claim.sub = '${uid}'` : `set role anon; set request.jwt.claim.sub = ''`);
  try { return (await db.query(q, p)).rows[0]; } finally { await db.exec(`reset role; set request.jwt.claim.sub = ''`); }
};
const PEMILIK = '11111111-1111-1111-1111-111111111111', ADMIN = '22222222-2222-2222-2222-222222222222', KRU = '33333333-3333-3333-3333-333333333333', MEMBER = '44444444-4444-4444-4444-444444444444';
const gagal = async (uid, q, p, pola) => { await assert.rejects(sebagai(uid, q, p), pola); };
const kunci = (st, n, ext = 'm4a') => `channel/${st}/2026-12-23/0000000${n}-0000-0000-0000-000000000000.${ext}`;
const tambah = (uid, st, n, judul, dur, hak = 'royalty_free_certified', key = kunci(st, n)) =>
  sebagai(uid, `select public.channel_track_add($1,$2,null,null,$3,'Artis',$4,'audio/mp4',500000,$5) j`, [st, key, judul, dur, hak]);

// 1. Kosong: website tetap dapat jawaban rapi.
assert.equal((await sebagai(null, `select public.channel_now('koi') j`)).j, null); // kosong: chip tidak tampil
assert.equal((await sebagai(null, `select public.channel_now('budi-ani') j`)).j, null); // slug acara Kenari = bukan station

// 2. Hanya pemilik yang menambah lagu.
for (const u of [null, ADMIN, KRU, MEMBER]) await gagal(u, `select public.channel_track_add('koi','${kunci('koi', 1)}',null,null,'A','x',60000,'audio/mp4',500000,'royalty_free_certified')`, [], /pemilik|permission/);
const a = (await tambah(PEMILIK, 'koi', 1, 'Lagu A', 60000)).j, b = (await tambah(PEMILIK, 'koi', 2, 'Lagu B', 120000)).j;
await tambah(PEMILIK, 'kolam', 3, 'Lagu Kolam', 90000);

// 3. Pagar Kenari: alamat file acara, folder station lain, dan kelas hak acara/pribadi ditolak oleh database.
await gagal(PEMILIK, `select public.channel_track_add('koi','events/budi-ani/vinyl-player/2026-12-23/00000009-0000-0000-0000-000000000000.mp3',null,null,'X','',60000,'audio/mpeg',500000,'royalty_free_certified')`, [], /channel_tracks_kunci/);
await gagal(PEMILIK, `select public.channel_track_add('koi','${kunci('kolam', 8)}',null,null,'X','',60000,'audio/mp4',500000,'royalty_free_certified')`, [], /channel_tracks_kunci/);
for (const hak of ['private_event', 'personal_private']) await assert.rejects(tambah(PEMILIK, 'koi', 7, 'X', 60000, hak), /rights_class/);
// Fungsi publik tidak pernah membaca tabel acara/kenari.
const teks = (await db.query(`select string_agg(pg_get_functiondef(p.oid), ' ') t from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'channel%'`)).rows[0].t;
assert.ok(!/kenari\.|events|vinyl_|event_devices|guests/.test(teks), 'fungsi channel menyebut tabel acara');

// 4. Tabel tertutup untuk anon & member Kolam.
for (const u of [null, MEMBER]) await gagal(u, `select count(*) from public.channel_tracks`, [], /permission/);

// 5. Daftar bawaan dari jam server: posisi di dalam lagu, berikutnya terisi.
const n1 = (await sebagai(null, `select public.channel_now('koi') j`)).j;
assert.equal(n1.mode, 'bawaan'); assert.equal(n1.offset_ms, 0); assert.equal(n1.next_check_ms, 30000);
assert.ok(Math.abs(Date.parse(n1.server_now) - Date.parse(n1.started_at) - n1.position_ms) < 2); // bentuk KEBUTUHAN-CHIP
assert.ok(!JSON.stringify(n1).includes('events/'));
assert.ok(n1.position_ms >= 0 && n1.position_ms < n1.track.duration_ms);
assert.ok(['Lagu A', 'Lagu B'].includes(n1.track.title) && n1.next.title !== n1.track.title);
assert.equal((await sebagai(null, `select public.channel_now('kolam') j`)).j.track.title, 'Lagu Kolam'); // station terpisah

// 6. Siaran: hanya pemilik; dua station sekaligus; anti ketuk ganda.
const cmd = (uid, op, trk = null, off = 0, st = '{koi,kolam}', id = crypto.randomUUID()) =>
  sebagai(uid, `select public.channel_command($1::text[],$2::uuid,$3,$4::uuid,$5) j`, [st, id, op, trk, off]);
for (const u of [null, ADMIN, KRU, MEMBER]) await assert.rejects(cmd(u, 'putar', a.id), /pemilik|permission/);
await assert.rejects(cmd(PEMILIK, 'putar', a.id), /perpustakaan Channel kolam/); // lagu harus ada di tiap station tujuan
const id1 = crypto.randomUUID();
const s1 = (await cmd(PEMILIK, 'putar', a.id, 5000, '{koi}', id1)).j;
assert.equal(s1.mode, 'siaran'); assert.equal(s1.track.title, 'Lagu A'); assert.ok(s1.position_ms >= 5000 && s1.position_ms < 7000);
const v = s1.version; assert.equal((await cmd(PEMILIK, 'putar', b.id, 0, '{koi}', id1)).j.version, v); // ketuk ganda diabaikan
assert.equal((await sebagai(null, `select public.channel_now('koi') j`)).j.track.title, 'Lagu A'); // pendengar ikut siaran
await assert.rejects(cmd(PEMILIK, 'jeda', null, 6000, '{koi}'), /Terlalu cepat/); // batas laju 250 ms
await new Promise((r) => setTimeout(r, 300));
assert.equal((await cmd(PEMILIK, 'jeda', null, 6000, '{koi}')).j.status, 'paused');

// 7. Penyiar hilang > 2 menit dan lagu tidak berjalan → kembali ke bawaan otomatis.
await db.exec(`update channel_state set host_seen_at = now() - interval '3 minutes' where station_id = 'koi'`);
assert.equal((await sebagai(null, `select public.channel_now('koi') j`)).j.mode, 'bawaan');
await db.exec(`update channel_state set status = 'playing', started_at = now() - interval '10 seconds', offset_ms = 0 where station_id = 'koi'`);
assert.equal((await sebagai(null, `select public.channel_now('koi') j`)).j.mode, 'siaran'); // lagu masih berjalan: tetap siaran
await new Promise((r) => setTimeout(r, 300));
assert.equal((await cmd(PEMILIK, 'selesai', null, 0, '{koi}')).j.mode, 'bawaan');

// 8. Pendengar dihitung tanpa data pribadi; lagu tersembunyi hilang dari bawaan dan dari link r2.
await sebagai(null, `select public.channel_now('koi', p_hemat => true, p_sesi => '${crypto.randomUUID()}') j`);
assert.equal((await sebagai(PEMILIK, `select public.channel_library('koi') j`)).j.listeners, 1);
await gagal(MEMBER, `select public.channel_library('koi')`, [], /pemilik/);
assert.equal((await db.query(`select public.channel_boleh_lihat('koi', array['${a.r2_key}']) ok`)).rows[0].ok, true);
assert.equal((await db.query(`select public.channel_boleh_lihat('koi', array['events/budi-ani/vinyl-player/x.mp3']) ok`)).rows[0].ok, false);
assert.equal((await db.query(`select public.channel_boleh_lihat('kolam', array['${a.r2_key}']) ok`)).rows[0].ok, false);
await sebagai(PEMILIK, `select public.channel_track_set($1, null, null, true, null) j`, [a.id]);
assert.equal((await db.query(`select public.channel_boleh_lihat('koi', array['${a.r2_key}']) ok`)).rows[0].ok, false);
for (let i = 0; i < 5; i++) assert.equal((await sebagai(null, `select public.channel_now('koi') j`)).j.track.title, 'Lagu B');
await gagal(null, `select public.channel_boleh_lihat('koi', array['x'])`, [], /permission/); // hanya r2-sign (service_role)

console.log('uji-channel: LULUS');
