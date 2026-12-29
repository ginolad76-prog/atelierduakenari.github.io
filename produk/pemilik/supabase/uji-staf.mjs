// Uji peran staf (pemilik / manajer / admin) + riwayat ubahan & Kembalikan. PGlite lokal, TIDAK pernah ke database asli.
// Jalankan dari akar repo setelah `python supabase/gabung.py`:  node produk/pemilik/supabase/uji-staf.mjs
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

const O = '00000000-0000-4000-8000-0000000000a1', MJ = '00000000-0000-4000-8000-0000000000b2', AD = '00000000-0000-4000-8000-0000000000c3', X = '00000000-0000-4000-8000-0000000000d4';
await db.exec(`insert into auth.users(id, email) values ('${O}', 'pemilik@contoh.test'), ('${MJ}', 'Manajer@Contoh.test'), ('${AD}', 'admin@contoh.test'), ('${X}', 'orang@contoh.test');
  insert into kenari.pemilik(user_id) values ('${O}');`);
const E1 = (await db.query(`insert into kenari.events(slug, style, config, owner) values ('acara-satu', 'jawa', '{"names":["Rina","Budi"],"date":"2027-01-10T10:00:00+08:00"}', '${O}') returning id`)).rows[0].id;
const E2 = (await db.query(`insert into kenari.events(slug, style, config, owner) values ('acara-dua', 'jawa', '{"names":["Ani","Dodi"]}', '${O}') returning id`)).rows[0].id;

const sebagai = async (uid, q, p) => {
  await db.exec(uid ? `set role authenticated; set request.jwt.claim.sub = '${uid}'` : 'set role anon');
  try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
};
const satu = async (uid, q, p) => Object.values((await sebagai(uid, q, p))[0])[0];
const nol = async (uid, t) => (await sebagai(uid, `select count(*)::int n from ${t}`).catch((e) => (/permission denied/.test(e.message) ? [{ n: 0 }] : Promise.reject(e))))[0].n; // ditolak = juga tidak terbaca
const tolak = (p, re = /hanya|tidak boleh|permission denied/i) => assert.rejects(p, re);

// ---------- T4: peran ----------
assert.equal(await satu(O, `select kenari.peran_saya()`), 'pemilik');
assert.equal(await satu(X, `select kenari.peran_saya()`), null, 'orang lain tanpa peran');
await sebagai(O, `select kenari.staf_tambah('manajer@contoh.test', 'manajer', 'Mira')`);        // email tidak peka huruf besar
await sebagai(O, `select kenari.staf_tambah('admin@contoh.test', 'admin', 'Adi')`);
await tolak(sebagai(O, `select kenari.staf_tambah('belum@contoh.test', 'admin', 'Belum')`), /belum punya akun/i);
await tolak(sebagai(O, `select kenari.staf_tambah('orang@contoh.test', 'pemilik', 'Curang')`), /peran/i);
await tolak(sebagai(MJ, `select kenari.staf_tambah('orang@contoh.test', 'admin', 'X')`));          // hanya pemilik mengatur staf
await tolak(sebagai(AD, `select kenari.staf_tambah('orang@contoh.test', 'admin', 'X')`));
await tolak(sebagai(X, `select * from kenari.staf_daftar()`));
assert.equal((await sebagai(O, `select * from kenari.staf_daftar()`)).length, 2);
assert.equal(await satu(MJ, `select kenari.peran_saya()`), 'manajer');
assert.equal(await satu(AD, `select kenari.peran_saya()`), 'admin');
assert.equal(await satu(MJ, `select kenari.boleh(array['manajer'])`), true);
assert.equal(await satu(AD, `select kenari.boleh(array['manajer'])`), false);
assert.equal(await satu(O, `select kenari.boleh(array['manajer'])`), true, 'pemilik selalu lolos');
// admin hanya acara yang ditugaskan; manajer semua acara; orang lain tidak satu pun
assert.equal(await satu(AD, `select kenari.boleh_acara($1)`, [E1]), false, 'admin baru tanpa tugas = tanpa acara');
await sebagai(O, `select kenari.staf_tugaskan($1, $2, true)`, [AD, E1]);
await tolak(sebagai(MJ, `select kenari.staf_tugaskan($1, $2, true)`, [AD, E2]));
assert.equal(await satu(AD, `select kenari.boleh_acara($1)`, [E1]), true);
assert.equal(await satu(AD, `select kenari.boleh_acara($1)`, [E2]), false);
assert.equal(await satu(MJ, `select kenari.boleh_acara($1)`, [E2]), true);
assert.equal(await satu(X, `select kenari.boleh_acara($1)`, [E1]), false);
assert.equal(await satu(null, `select kenari.boleh_acara($1)`, [E1]).catch(() => false), false, 'anon tidak pernah lolos');
// uang: pemilik saja; manajer hanya bila sakelar dinyalakan pemilik; admin tidak pernah
assert.equal(await satu(O, `select kenari.boleh_uang()`), true);
assert.equal(await satu(MJ, `select kenari.boleh_uang()`), false, 'uang tertutup bawaannya');
await tolak(sebagai(AD, `select kenari.staf_ubah($1, 'manajer', true)`, [AD]));                   // staf tidak menaikkan diri sendiri
await sebagai(O, `select kenari.staf_ubah($1, 'manajer', true)`, [MJ]);
assert.equal(await satu(MJ, `select kenari.boleh_uang()`), true);
await sebagai(O, `select kenari.staf_ubah($1, 'admin', true)`, [AD]);
assert.equal(await satu(AD, `select kenari.boleh_uang()`), false, 'admin tidak pernah melihat uang walau sakelar hidup');
await sebagai(O, `select kenari.staf_ubah($1, 'manajer', false)`, [MJ]);
assert.equal(await satu(MJ, `select kenari.boleh_uang()`), false);
// tabel staf tidak bisa dibaca langsung oleh staf / orang lain
assert.equal(await nol(MJ, 'kenari.staf'), 0);
assert.equal(await nol(X, 'kenari.staf_acara'), 0);
// cabut: langsung kehilangan akses
await sebagai(O, `select kenari.staf_cabut($1)`, [MJ]);
assert.equal(await satu(MJ, `select kenari.peran_saya()`), null);
assert.equal(await satu(MJ, `select kenari.boleh_acara($1)`, [E1]), false);
console.log('OK T4: peran pemilik/manajer/admin, tugas per acara, sakelar uang, cabut');

// ---------- T5: riwayat ubahan + Kembalikan ----------
await sebagai(O, `update kenari.events set config = config || '{"names":["Rina","Budiman"]}' where id = $1`, [E1]);
let r = await sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1]);
const nama = r.find((x) => x.bagian === 'config.names');
assert.ok(nama, 'ubahan nama tercatat');
assert.equal(nama.oleh_jenis, 'pemilik');
assert.deepEqual(nama.sebelum, ['Rina', 'Budi']);
assert.deepEqual(nama.sesudah, ['Rina', 'Budiman']);
assert.equal(r.filter((x) => x.bagian === 'config.date').length, 0, 'yang tidak berubah tidak dicatat');
assert.ok((await sebagai(AD, `select * from kenari.riwayat_daftar($1)`, [E1])).length > 0, 'admin bertugas melihat riwayat acaranya');
await tolak(sebagai(AD, `select * from kenari.riwayat_daftar($1)`, [E2]));
await tolak(sebagai(X, `select * from kenari.riwayat_daftar($1)`, [E1]));
await tolak(sebagai(null, `select * from kenari.riwayat_daftar($1)`, [E1]));
assert.equal(await nol(X, 'kenari.riwayat'), 0, 'tabel riwayat tidak terbaca langsung');
// Kembalikan (oleh admin bertugas): isi lama pulih dan Kembalikan ikut tercatat
await sebagai(AD, `select kenari.riwayat_kembalikan($1)`, [nama.id]);
assert.deepEqual((await db.query(`select config->'names' n from kenari.events where id = $1`, [E1])).rows[0].n, ['Rina', 'Budi']);
r = await sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1]);
const balik = r.find((x) => x.dikembalikan_dari === nama.id);
assert.ok(balik, 'Kembalikan tercatat');
assert.equal(balik.oleh_jenis, 'admin');
assert.equal(String(balik.oleh), AD);
// Kembalikan bisa dibatalkan: kembalikan baris Kembalikan itu sendiri
await sebagai(O, `select kenari.riwayat_kembalikan($1)`, [balik.id]);
assert.deepEqual((await db.query(`select config->'names' n from kenari.events where id = $1`, [E1])).rows[0].n, ['Rina', 'Budiman']);
await tolak(sebagai(X, `select kenari.riwayat_kembalikan($1)`, [nama.id]));
// kunci yang baru ditambah: Kembalikan menghapusnya lagi
await sebagai(O, `update kenari.events set config = config || '{"quote":"Doa"}' where id = $1`, [E1]);
const q = (await sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1])).find((x) => x.bagian === 'config.quote');
await sebagai(O, `select kenari.riwayat_kembalikan($1)`, [q.id]);
assert.equal((await db.query(`select config ? 'quote' ada from kenari.events where id = $1`, [E1])).rows[0].ada, false);
// ganti tema: tercatat, dan Kembalikan memulangkan tema beserta warnanya; isi lain tetap
await sebagai(O, `update kenari.events set config = config || '{"theme":{"bg":"#111111"}}' where id = $1`, [E1]);
await sebagai(O, `update kenari.events set style = 'gebyok-asri', config = config || '{"theme":{"bg":"#F4EDE0"}}' where id = $1`, [E1]);
const gaya = (await sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1])).find((x) => x.bagian === 'style');
assert.deepEqual([gaya.sebelum, gaya.sesudah, gaya.oleh_jenis], ['jawa', 'gebyok-asri', 'pemilik'], 'ganti tema tercatat');
await tolak(sebagai(X, `select kenari.riwayat_kembalikan($1)`, [gaya.id]));
await sebagai(O, `select kenari.riwayat_kembalikan($1)`, [gaya.id]);
assert.deepEqual((await db.query(`select style, config->'theme'->>'bg' bg, config->'names' n from kenari.events where id = $1`, [E1])).rows[0], { style: 'jawa', bg: '#111111', n: ['Rina', 'Budiman'] }, 'tema dan warnanya kembali bersama');
// tamu: tambah, ubah, hapus tercatat; hapus bisa dikembalikan utuh
await sebagai(O, `insert into kenari.guests(event_id, code, name) values ($1, 'tamu01', 'Pak Joko')`, [E1]);
await sebagai(O, `update kenari.guests set name = 'Pak Joko Santoso' where code = 'tamu01'`);
await sebagai(O, `delete from kenari.guests where code = 'tamu01'`);
const tamu = (await sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1])).filter((x) => x.bagian === 'tamu');
assert.equal(tamu.length, 3, 'tambah, ubah, hapus tamu tercatat');
const hapus = tamu.find((x) => x.sesudah === null);
await sebagai(O, `select kenari.riwayat_kembalikan($1)`, [hapus.id]);
assert.equal((await db.query(`select name from kenari.guests where code = 'tamu01'`)).rows[0]?.name, 'Pak Joko Santoso', 'tamu yang terhapus kembali utuh');
// ---------- Kembalikan aman (29 Des 2026): tidak menimpa diam-diam, tamu dan jawabannya tidak pernah hilang ----------
const baris1 = async (q, p) => (await db.query(q, p)).rows[0];
const daftar = () => sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1]);
const kembalikan = (id, ...s) => sebagai(O, s.length ? `select kenari.riwayat_kembalikan($1, $2::jsonb)` : `select kenari.riwayat_kembalikan($1)`, [id, ...s.map((x) => JSON.stringify(x))]);
const isiKota = async () => (await baris1(`select config->>'city' c from kenari.events where id = $1`, [E1])).c;
const kota = (v) => sebagai(O, `update kenari.events set config = config || jsonb_build_object('city', $2::text) where id = $1`, [E1, v]);
await kota('Samarinda'); await kota('Balikpapan');
const lama = (await daftar()).find((x) => x.bagian === 'config.city' && x.sesudah === 'Balikpapan');
await kota('Bontang');                                                                            // orang lain mengubah lagi
await assert.rejects(kembalikan(lama.id), /sudah diubah lagi/i, 'ubahan lebih baru tidak ditimpa diam-diam');
assert.equal(await isiKota(), 'Bontang');
assert.equal((await daftar()).find((x) => x.id === lama.id).sekarang, 'Bontang', 'riwayat membawa isi sekarang');
await assert.rejects(kembalikan(lama.id, 'Balikpapan'), /sudah diubah lagi/i, 'isi berubah lagi sesudah layar dibuka = tetap ditahan');
await kembalikan(lama.id, 'Bontang'); assert.equal(await isiKota(), 'Samarinda', 'sesudah pemilik setuju atas isi yang ia lihat, kembali');
// tamu: hanya kolom yang berubah saat itu yang kembali
const G = (await baris1(`insert into kenari.guests(event_id, code, name, phone) values ($1, 'tamu02', 'Bu Sri', '628111111111') returning id`, [E1])).id;
await sebagai(O, `update kenari.guests set name = 'Bu Sri Rahayu' where id = $1`, [G]);
await sebagai(O, `update kenari.guests set phone = '628222222222' where id = $1`, [G]);
const ganti = (await daftar()).find((x) => x.baris === G && x.sesudah?.name === 'Bu Sri Rahayu' && x.sebelum?.name === 'Bu Sri');
await kembalikan(ganti.id);
assert.deepEqual(await baris1(`select name, phone from kenari.guests where id = $1`, [G]), { name: 'Bu Sri', phone: '628222222222' }, 'nomor yang diganti belakangan tidak ikut mundur');
// tambah tamu dibatalkan sesudah ia menjawab: tersembunyi, lalu muncul lagi utuh. Termasuk pintu terkunci dan jawaban turunan.
await db.exec(`insert into kenari.rsvps(event_id, guest_id, name, attend, people, answers) values ('${E1}', '${G}', 'Bu Sri', true, 3, '{"menu":"ikan"}');
  insert into kenari.wishes(event_id, guest_id, name, body) values ('${E1}', '${G}', 'Bu Sri', 'Selamat menempuh hidup baru');
  insert into kenari.gift_confirms(event_id, guest_id, name, via) values ('${E1}', '${G}', 'Bu Sri', 'kado');
  insert into kenari.guestbook_checkins(event_id, guest_id) values ('${E1}', '${G}');
  insert into kenari.guestbook_gifts(event_id, checkin_id, jenis, nominal) select event_id, id, 'amplop', 500000 from kenari.guestbook_checkins where guest_id = '${G}';
  insert into kenari.tamu_atur(guest_id, batas_hp) values ('${G}', 4);
  insert into kenari.tamu_hp(guest_id, hp_hash, status) values ('${G}', 'abc', 'masuk');
  insert into kenari.audio_jauh_tiket(event_id, guest_id, r2_key) values ('${E1}', '${G}', 'acara/a.webm');
  insert into kenari.undangan_atur(event_id, mode) values ('${E1}', 'kunci') on conflict (event_id) do update set mode = 'kunci';`);
const MILIK = ['rsvps', 'wishes', 'gift_confirms', 'guestbook_checkins', 'tamu_atur', 'tamu_hp', 'audio_jauh_tiket'];
const potret = async () => { const h = {}; for (const t of MILIK) h[t] = (await db.query(`select to_jsonb(x) j from kenari.${t} x where guest_id = $1`, [G])).rows.map((x) => x.j); h.hadiah = (await db.query(`select to_jsonb(x) j from kenari.guestbook_gifts x join kenari.guestbook_checkins c on c.id = x.checkin_id where c.guest_id = $1`, [G])).rows.map((x) => x.j); return h; };
const utuh = await potret(); for (const t of MILIK) assert.equal(utuh[t].length, 1, t); assert.equal(utuh.hadiah[0].nominal, 500000);
const tambahTamu = (await daftar()).find((x) => x.baris === G && x.sebelum === null);
await kembalikan(tambahTamu.id, tambahTamu.sekarang);
assert.equal(await baris1(`select 1 from kenari.guests where id = $1`, [G]), undefined, 'tidak ada lagi di daftar tamu');
assert.equal((await baris1(`select count(*)::int n from kenari.wishes where body like 'Selamat menempuh%'`)).n, 1, 'ucapannya tetap ada');
let balikTamu = (await daftar()).find((x) => x.baris === G && x.sesudah === null);
await kembalikan(balikTamu.id);
assert.deepEqual(await potret(), utuh, 'muncul lagi dengan RSVP, ucapan, kado, check-in, dan HP yang sama persis');
// tombol Hapus di daftar tamu lewat jalan yang sama
await sebagai(O, `delete from kenari.guests where id = $1`, [G]);
balikTamu = (await daftar()).find((x) => x.baris === G && x.sesudah === null);
await kembalikan(balikTamu.id); assert.deepEqual(await potret(), utuh, 'tamu yang dihapus juga kembali dengan jawabannya');
// kodenya sudah dipakai tamu lain: ditolak dengan jelas, simpanannya tetap ada
await sebagai(O, `delete from kenari.guests where id = $1`, [G]);
await sebagai(O, `insert into kenari.guests(event_id, code, name) values ($1, 'tamu02', 'Tamu Lain')`, [E1]);
balikTamu = (await daftar()).find((x) => x.baris === G && x.sesudah === null);
await assert.rejects(kembalikan(balikTamu.id), /kode/i);
await sebagai(O, `delete from kenari.guests where event_id = $1 and code = 'tamu02'`, [E1]);
await kembalikan(balikTamu.id); assert.deepEqual(await potret(), utuh);
// simpanan tidak terbaca siapa pun secara langsung, dan acara tetap bisa dihapus
for (const u of [O, AD, X, null]) assert.equal(await nol(u, 'kenari.tamu_arsip'), 0);
const E3 = (await baris1(`insert into kenari.events(slug, style, config, owner) values ('acara-tiga', 'jawa', '{}', '${O}') returning id`)).id;
await db.exec(`insert into kenari.guests(event_id, code, name) values ('${E3}', 'tamu09', 'Pak Tiga')`);
await db.exec(`delete from kenari.events where id = '${E3}'`);
// hadiah: nomornya sudah dipakai orang lain = ditolak jelas dan tidak ada yang hilang; tablet yang sudah dihapus = dikosongkan; sakelar buku tamu mati = pemilik tetap bisa
const P = (await baris1(`insert into kenari.event_devices(event_id, label, code_hash, produk) values ($1, 'Pos A', 'uji-hash', 'buku-tamu-digital') returning id`, [E1])).id;
await db.exec(`update kenari.guestbook_gifts set nomor = 'A-3', perangkat_id = '${P}', r2_key = 'acara/kado.jpg' where event_id = '${E1}'`);
await sebagai(O, `delete from kenari.guests where id = $1`, [G]);
await db.exec(`delete from kenari.event_devices where id = '${P}';
  insert into kenari.guestbook_checkins(event_id, nama) values ('${E1}', 'Tamu Datang');
  insert into kenari.guestbook_gifts(event_id, checkin_id, jenis, nomor) select '${E1}', id, 'kado', 'A-3' from kenari.guestbook_checkins where nama = 'Tamu Datang'`);
const hilang = (await daftar()).find((x) => x.baris === G && x.sesudah === null);
await assert.rejects(kembalikan(hilang.id), /Nomor hadiah A-3 sudah dipakai/);
assert.equal((await baris1(`select count(*)::int n from kenari.tamu_arsip where guest_id = $1`, [G])).n, 1, 'simpanan tetap utuh sesudah ditolak');
assert.equal(await baris1(`select 1 from kenari.guests where id = $1`, [G]), undefined, 'tidak setengah jadi');
await db.exec(`delete from kenari.guestbook_checkins where nama = 'Tamu Datang'; update kenari.events set config = config || '{"guestbook":{"mati":{"tamu":true,"hadiah":true}}}' where id = '${E1}'`);
await kembalikan(hilang.id);
utuh.hadiah[0] = { ...utuh.hadiah[0], nomor: 'A-3', r2_key: 'acara/kado.jpg', perangkat_id: null };
assert.deepEqual(await potret(), utuh);
// tema: warna yang diubah sesudah ganti tema tidak tertimpa diam-diam
await sebagai(O, `update kenari.events set style = 'gebyok-asri', config = config || '{"theme":{"bg":"#F4EDE0"}}' where id = $1`, [E1]);
const gaya2 = (await daftar()).find((x) => x.bagian === 'style');
assert.equal(gaya2.sekarang, 'gebyok-asri');
await sebagai(O, `update kenari.events set config = config || '{"theme":{"bg":"#ABCDEF"}}' where id = $1`, [E1]);
await assert.rejects(kembalikan(gaya2.id, 'gebyok-asri'), /sudah diubah lagi/);
const gaya3 = (await daftar()).find((x) => x.id === gaya2.id);
assert.deepEqual(gaya3.sekarang, { style: 'gebyok-asri', theme: { bg: '#ABCDEF' } });
await kembalikan(gaya3.id, gaya3.sekarang);
assert.deepEqual(await baris1(`select style, config->'theme'->>'bg' bg from kenari.events where id = $1`, [E1]), { style: 'jawa', bg: '#111111' });
assert.equal((await daftar()).find((x) => x.id === gaya2.id).sekarang, 'jawa');
await sebagai(O, `update kenari.events set style = 'bugis' where id = $1`, [E1]); await sebagai(O, `update kenari.events set style = 'banjar' where id = $1`, [E1]);
await assert.rejects(kembalikan((await daftar()).find((x) => x.bagian === 'style' && x.sesudah === 'bugis').id), /sudah diubah lagi/, 'ganti tema tanpa warna juga dijaga');
// berkas pembatal: berhenti kalau masih ada tamu tersembunyi yang punya jawaban; sesudah dimunculkan, bentuk lama kembali; pasang ulang aman
const batal = readFileSync(`${proj}/produk/pemilik/supabase/BATAL-kembalikan-aman.sql`, 'utf8');
await sebagai(O, `delete from kenari.guests where id = $1`, [G]);
await assert.rejects(db.exec(batal), /Munculkan dulu/); await db.exec('rollback');
await kembalikan((await daftar()).find((x) => x.baris === G && x.sesudah === null).id);
await db.exec(batal);
// pembatal sakelar website: tabel dan semua fungsinya hilang, yang lain tidak tersentuh, dan bisa dipasang ulang
const sisa = async () => (await baris1(`select (select count(*) from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'kenari' and p.proname like 'sakelar\\_%')::int f, to_regclass('kenari.sakelar_versi') is not null t`));
assert.deepEqual(await sisa(), { f: 7, t: true });
await db.exec(readFileSync(`${proj}/produk/pemilik/supabase/BATAL-sakelar.sql`, 'utf8'));
assert.deepEqual(await sisa(), { f: 0, t: false });
assert.equal('sekarang' in (await daftar())[0], false); assert.equal((await baris1(`select to_regclass('kenari.tamu_arsip') t`)).t, null);
await db.exec(readFileSync(`${proj}/supabase/JALANKAN-DI-USAHA.sql`, 'utf8'));
assert.equal('sekarang' in (await daftar())[0], true); assert.deepEqual(await potret(), utuh); assert.deepEqual(await sisa(), { f: 7, t: true });
console.log('OK Kembalikan aman: ubahan baru tidak tertimpa, tamu dan semua jawabannya bisa kembali');
// label pengantin hanya bisa dari fungsi server (akun masuk tidak bisa memalsukan)
await sebagai(O, `update kenari.events set config = config || jsonb_build_object('x', 1 + 0 * length(set_config('kenari.oleh', 'pengantin', true))) where id = $1`, [E1]);
const palsu = (await sebagai(O, `select * from kenari.riwayat_daftar($1)`, [E1])).find((x) => x.bagian === 'config.x');
assert.equal(palsu.oleh_jenis, 'pemilik', 'akun masuk tidak bisa menyamar sebagai pengantin');
// pembersihan: riwayat acara yang sudah lewat lama dibuang, acara lain aman
await db.exec(`update kenari.events set config = config || '{"date":"2025-01-01T10:00:00+08:00"}' where id = '${E2}'`);
await db.exec(`update kenari.events set config = config || '{"names":["Ani","Dodik"]}' where id = '${E2}'`);
await sebagai(O, `select kenari.riwayat_bersihkan()`);
assert.equal((await db.query(`select count(*)::int n from kenari.riwayat where event_id = $1`, [E2])).rows[0].n, 0);
assert.ok((await db.query(`select count(*)::int n from kenari.riwayat where event_id = $1`, [E1])).rows[0].n > 0);
await tolak(sebagai(MJ, `select kenari.riwayat_bersihkan()`));
// simpanan tamu tersembunyi ikut batas simpan pilihan klien, fotonya masuk daftar hapus
const E4 = (await baris1(`insert into kenari.events(slug, style, config, owner) values ('acara-lalu', 'jawa', jsonb_build_object('date', to_char(now() - interval '40 days', 'YYYY-MM-DD'), 'guestbook', '{"hapus_hari":30}'::jsonb), '${O}') returning id`)).id;
await db.exec(`insert into kenari.guests(event_id, code, name) values ('${E4}', 'tamu08', 'Pak Lalu'); insert into kenari.guestbook_checkins(event_id, guest_id) select event_id, id from kenari.guests where code = 'tamu08';
  insert into kenari.guestbook_gifts(event_id, checkin_id, jenis, r2_key) select event_id, id, 'kado', 'lalu/kado.jpg' from kenari.guestbook_checkins where event_id = '${E4}'; delete from kenari.guests where code = 'tamu08'`);
await sebagai(O, `select kenari.riwayat_bersihkan()`);
assert.equal((await baris1(`select count(*)::int n from kenari.tamu_arsip where event_id = $1`, [E4])).n, 0);
assert.equal((await baris1(`select count(*)::int n from kenari.gb_hapus_r2 where r2_key = 'lalu/kado.jpg'`)).n, 1); await db.exec(`delete from kenari.events where id = '${E4}'`);
console.log('OK T5: riwayat acara & tamu, Kembalikan (bisa dibatalkan), label tidak bisa dipalsukan, pembersihan');
// ---- T4b: staf membaca acara & tamu (hanya baca); admin hanya acara tugasnya; dicabut/orang lain tidak ----
await db.exec(`delete from kenari.staf_acara; delete from kenari.staf;
  insert into kenari.staf(user_id, peran, nama) values ('${MJ}', 'manajer', 'Rani'), ('${AD}', 'admin', 'Dodi');
  insert into kenari.staf_acara(user_id, event_id) values ('${AD}', '${E1}');
  insert into kenari.guests(event_id, code, name) values ('${E1}', 'baca01', 'Bu Sari'), ('${E2}', 'baca02', 'Pak Budi');`);
const ev = async (u) => (await sebagai(u, `select slug from kenari.events where slug like 'acara-%' order by slug`)).map((r) => r.slug);
const tm = async (u) => (await sebagai(u, `select name from kenari.guests where code like 'baca%' order by name`)).map((r) => r.name);
assert.deepEqual(await ev(MJ), ['acara-dua', 'acara-satu'], 'manajer membaca semua acara');
assert.ok((await tm(MJ)).includes('Pak Budi') && (await tm(MJ)).includes('Bu Sari'), 'manajer membaca tamu semua acara');
assert.deepEqual(await ev(AD), ['acara-satu'], 'admin hanya acara tugasnya');
assert.deepEqual(await tm(AD), ['Bu Sari'], 'admin hanya tamu acara tugasnya');
assert.deepEqual(await ev(X), [], 'akun lain tidak membaca apa pun');
assert.deepEqual(await tm(X), []);
assert.ok((await ev(O)).length >= 2, 'pemilik tetap membaca semua');
// hanya baca: ubah / hapus / tambah oleh staf tidak mengenai baris mana pun
await sebagai(MJ, `update kenari.events set config = config || '{"x":"staf"}' where id = $1`, [E1]);
await sebagai(AD, `delete from kenari.guests where code = 'baca01'`);
assert.equal((await db.query(`select count(*)::int n from kenari.events where config ? 'x' and config->>'x' = 'staf'`)).rows[0].n, 0, 'staf tidak bisa mengubah acara');
assert.equal((await db.query(`select count(*)::int n from kenari.guests where code = 'baca01'`)).rows[0].n, 1, 'staf tidak bisa menghapus tamu');
await tolak(sebagai(MJ, `insert into kenari.events(slug, style, config, owner) values ('palsu', 'jawa', '{}', '${MJ}')`), /row-level security|permission denied/i);
await db.exec(`update kenari.staf set dicabut = now() where user_id = '${AD}'`);
assert.deepEqual(await ev(AD), [], 'admin dicabut langsung tidak membaca');
console.log('OK T4b: staf hanya membaca acara & tamu sesuai peran; tidak bisa mengubah; dicabut = tertutup');
console.log('uji-staf: semua lolos');
