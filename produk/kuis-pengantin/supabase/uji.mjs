// Uji SQL Kuis Pengantin di PGlite lokal (tidak pernah menyentuh Supabase asli). Jalankan: node produk/kuis-pengantin/supabase/uji.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const proj = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\/]$/, '');
const pg = `${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist`;
const { PGlite } = await import(pathToFileURL(`${pg}/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${pg}/contrib/pgcrypto.js`).href);
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, created_at timestamptz default now());
  alter table storage.objects enable row level security; grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:greatest(cardinality(string_to_array(name, '/')) - 1, 0)] $$;`);
await db.exec(readFileSync(`${proj}/produk/undangan-digital/supabase/schema.sql`, 'utf8'));
const sql = readFileSync(new URL('kuis.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]);
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];
const gagal = (janji, pola) => assert.rejects(janji, pola);

const acara = (slug, paket) => satu(pem, `insert into events(slug, style, config, status, owner) values ($1,'jawa',$2,'live',$3) returning id`,
  [slug, JSON.stringify({ names: ['Rina', 'Fajar'], paket: paket ? { 'kuis-pengantin': { pilihan: 'standar' } } : {} }), P]);
const E = await acara('acara-kuis', true), Etanpa = await acara('acara-tanpa', false);
const soal = [['Di mana pertama kali bertemu?', ['Kampus', 'Kantor', 'Kafe'], 2], ['Siapa yang lebih dulu menyapa?', ['Rina', 'Fajar'], 1]];
for (const [i, [t, p, b]] of soal.entries()) await pem(`insert into kuis_soal(event_id, urut, teks, pilihan, benar) values ($1,$2,$3,$4,$5)`, [E, i + 1, t, p, b]);

// batas isi soal
await gagal(pem(`insert into kuis_soal(event_id, urut, teks, pilihan, benar) values ($1,9,'Soal?',$2,0)`, [E, ['satu']]), /check/);
await gagal(pem(`insert into kuis_soal(event_id, urut, teks, pilihan, benar) values ($1,9,'Soal?',$2,2)`, [E, ['a', 'b']]), /check/);
await gagal(pem(`insert into kuis_soal(event_id, urut, teks, pilihan, benar) values ($1,9,'Soal?',$2,0)`, [E, ['a', ' ']]), /check/);

// RLS: anon & bukan pemilik tidak melihat tabel; kode kru tertutup
await gagal(anon(`select * from kuis_soal`), /permission/);
assert.equal((await lain(`select * from kuis_soal`)).length, 0);
await gagal(lain(`select kuis_kunci_baru('acara-kuis')`), /Hanya pemilik/);
const kode = await satu(pem, `select kuis_kunci_baru('acara-kuis')`);
assert.match(kode, /^[a-z0-9]{8}$/);
await gagal(pem(`select kunci_hash from kuis_sesi`), /permission/);
for (const f of ['kuis__acara(\'x\')', 'kuis__papan(null, 1)', 'kuis__kru(\'x\',\'y\')']) await gagal(anon(`select ${f}`), /permission/);

// paket: acara tanpa paket = tidak ada kuis
assert.equal(await satu(anon, `select kuis_status('acara-tanpa')`), null);
await gagal(anon(`select kuis_gabung('acara-tanpa', 'sesi-aaaaaaaaaaaaaaaa', 'A')`), /tidak ditemukan/);

// tamu bergabung; nama dibersihkan; sesi tidak valid ditolak
const S1 = 'sesi-1111111111111111', S2 = 'sesi-2222222222222222', S3 = 'sesi-3333333333333333';
const g1 = await satu(anon, `select kuis_gabung('acara-kuis', $1, $2)`, [S1, '  <b>Budi</b>\u0007   Santoso dari Samarinda kota tepian  ']);
assert.equal(g1.nama, 'bBudi/b Santoso dari Samarinda'.slice(0, 30)); assert.match(g1.kode, /^\d{4}$/);
await satu(anon, `select kuis_gabung('acara-kuis', $1, 'Sari')`, [S2]);
await satu(anon, `select kuis_gabung('acara-kuis', $1, 'Meja 3')`, [S3]);
const g1b = await satu(anon, `select kuis_gabung('acara-kuis', $1, 'Budi')`, [S1]); // ganti nama, kode sama
assert.equal(g1b.kode, g1.kode); assert.equal(g1b.nama, 'Budi');
await gagal(anon(`select kuis_gabung('acara-kuis', 'pendek', 'X')`), /Sesi HP tidak valid/);
await gagal(anon(`select kuis_gabung('acara-kuis', $1, '   ')`, ['sesi-4444444444444444']), /Nama belum diisi/);

// status awal; jawab sebelum mulai ditolak
let st = await satu(anon, `select kuis_status('acara-kuis', $1)`, [S1]);
assert.equal(st.tahap, 'tutup'); assert.equal(st.total, 2); assert.equal(st.peserta, 3); assert.equal(st.saya.nama, 'Budi');
await gagal(anon(`select kuis_jawab('acara-kuis', $1, 1, 0)`, [S1]), /sudah habis/);

// kru: kode salah ditolak; maju pakai p_dari (dobel tekan aman)
await gagal(anon(`select kuis_maju('acara-kuis', 'salahsalah', 'tutup:0')`), /Kode kuis salah/);
assert.equal((await satu(anon, `select kuis_maju('acara-kuis', $1, 'tutup:0')`, [kode])).tahap, 'tunggu'); // TV: QR kuis
await gagal(anon(`select kuis_maju('acara-tanpa', $1, 'tunggu:0')`, [kode]), /Kode kuis salah/);
st = await satu(anon, `select kuis_maju('acara-kuis', $1, 'tunggu:0')`, [kode.toUpperCase()]);
assert.equal(st.tahap, 'soal'); assert.equal(st.soal_ke, 1);
st = await satu(anon, `select kuis_maju('acara-kuis', $1, 'tunggu:0')`, [kode]); // dobel: tidak maju lagi
assert.equal(st.tahap, 'soal'); assert.equal(st.soal_ke, 1);
assert.equal(st.benar, undefined, 'kunci jawaban bocor saat soal dibuka');
assert.deepEqual(st.soal.pilihan, ['Kampus', 'Kantor', 'Kafe']);

// menjawab: terlalu cepat ditolak, lalu benar/salah; tidak bisa ganti jawaban
await gagal(anon(`select kuis_jawab('acara-kuis', $1, 1, 2)`, [S1]), /sudah habis/); // detik 0: tombol belum muncul
await pem(`update kuis_sesi set mulai = now() - interval '3 seconds'`);              // tombol baru muncul
assert.equal((await satu(anon, `select kuis_jawab('acara-kuis', $1, 1, 2)`, [S1])).pilih, 2);
assert.equal((await satu(anon, `select kuis_jawab('acara-kuis', $1, 1, 0)`, [S1])).pilih, 2, 'jawaban bisa diganti');
await pem(`update kuis_sesi set mulai = now() - interval '10.5 seconds'`);           // 7,5 dtk: setengah bonus
await satu(anon, `select kuis_jawab('acara-kuis', $1, 1, 2)`, [S2]);
await satu(anon, `select kuis_jawab('acara-kuis', $1, 1, 0)`, [S3]);                  // salah
await gagal(anon(`select kuis_jawab('acara-kuis', $1, 1, 7)`, ['sesi-5555555555555555']), /Isi nama dulu/);
await satu(anon, `select kuis_gabung('acara-kuis', 'sesi-5555555555555555', 'Telat')`);
await gagal(anon(`select kuis_jawab('acara-kuis', 'sesi-5555555555555555', 1, 7)`), /tidak valid/);
await gagal(anon(`select kuis_jawab('acara-kuis', 'sesi-5555555555555555', 2, 0)`), /sudah habis/); // soal lain
await pem(`update kuis_sesi set mulai = now() - interval '21 seconds'`);             // lewat 15 dtk + toleransi 2
await gagal(anon(`select kuis_jawab('acara-kuis', 'sesi-5555555555555555', 1, 2)`), /sudah habis/);
assert.deepEqual((await pem(`select p.nama, j.skor from kuis_jawab j join kuis_peserta p on p.id = j.peserta_id order by j.skor desc`)).map((r) => [r.nama, [1000, 750, 0].find((x) => Math.abs(x - r.skor) <= 10)]), // selisih 10: mesin lambat = jawaban telat sepersekian detik
  [['Budi', 1000], ['Sari', 750], ['Meja 3', 0]]);
st = await satu(anon, `select kuis_status('acara-kuis', $1)`, [S2]);
assert.equal(st.dijawab, 3); assert.equal(st.saya.pilih, 2); assert.equal(st.saya.benar, null, 'benar/salah bocor saat soal dibuka'); assert.equal(st.saya.skor, 0, 'poin soal berjalan bocor saat soal dibuka');

// kunci: jawaban benar, hitungan per pilihan, 5 besar, peringkat saya
st = await satu(anon, `select kuis_maju('acara-kuis', $1, 'soal:1')`, [kode]);
assert.equal(st.tahap, 'kunci'); assert.equal(st.benar, 2); assert.deepEqual(st.hitung, [1, 0, 2]);
assert.deepEqual(st.papan.map((x) => x.nama), ['Budi', 'Sari', 'Meja 3', 'Telat']);
assert.equal(st.papan[0].kode, undefined, 'kode juara tampil di TV');
st = await satu(anon, `select kuis_status('acara-kuis', $1)`, [S2]);
assert.equal(st.saya.benar, true); assert.equal(st.saya.peringkat, 2); assert.ok(Math.abs(st.saya.skor - 750) <= 10, `skor Sari ${st.saya.skor}`);
await gagal(anon(`select kuis_jawab('acara-kuis', 'sesi-5555555555555555', 1, 2)`), /sudah habis/);

// soal 2 → juara → selesai
await satu(anon, `select kuis_maju('acara-kuis', $1, 'kunci:1')`, [kode]);
await pem(`update kuis_sesi set mulai = now() - interval '5 seconds'`);
await satu(anon, `select kuis_jawab('acara-kuis', $1, 2, 1)`, [S3]);
await satu(anon, `select kuis_maju('acara-kuis', $1, 'soal:2')`, [kode]);
st = await satu(anon, `select kuis_maju('acara-kuis', $1, 'kunci:2')`, [kode]);
assert.equal(st.tahap, 'juara'); assert.deepEqual(st.juara.map((x) => x.nama), ['Budi', 'Meja 3', 'Sari']);
const juara = await satu(anon, `select kuis_juara('acara-kuis', $1)`, [kode]);
assert.equal(juara.length, 3); assert.match(juara[0].kode, /^\d{4}$/); assert.equal(juara[0].nama, 'Budi');
await gagal(anon(`select kuis_juara('acara-kuis', 'salahsalah')`), /Kode kuis salah/);
st = await satu(anon, `select kuis_maju('acara-kuis', $1, 'juara:2')`, [kode]);
assert.equal(st.tahap, 'selesai');
st = await satu(anon, `select kuis_maju('acara-kuis', $1, 'selesai:2')`, [kode]);
assert.equal(st.tahap, 'selesai');

// pemilik boleh memajukan tanpa kode; ulang menghapus peserta & jawaban
st = await satu(pem, `select kuis_ulang('acara-kuis', null)`);
assert.equal(st.tahap, 'tutup'); assert.equal(st.peserta, 0);
assert.equal(await satu(pem, `select count(*)::int from kuis_jawab`), 0);
await gagal(lain(`select kuis_ulang('acara-kuis', null)`), /Kode kuis salah/);
// kode diganti: kode lama tidak berlaku
const kode2 = await satu(pem, `select kuis_kunci_baru('acara-kuis')`);
await gagal(anon(`select kuis_maju('acara-kuis', $1, 'tutup:0')`, [kode]), /Kode kuis salah/);
assert.equal((await satu(anon, `select kuis_maju('acara-kuis', $1, 'tutup:0')`, [kode2])).tahap, 'tunggu');
// acara tanpa soal tidak bisa dimulai
await pem(`delete from kuis_soal`); await pem(`select kuis_ulang('acara-kuis', null)`);
await gagal(anon(`select kuis_maju('acara-kuis', $1, 'tutup:0')`, [kode2]), /belum diisi/);

// BATAL bersih
await db.exec(readFileSync(new URL('BATAL-kuis.sql', import.meta.url), 'utf8'));
assert.equal(await satu(pem, `select count(*)::int from pg_proc where proname like 'kuis%'`), 0);
assert.equal(await satu(pem, `select count(*)::int from pg_tables where tablename like 'kuis%'`), 0);
console.log('Kuis Pengantin: semua uji lolos');
