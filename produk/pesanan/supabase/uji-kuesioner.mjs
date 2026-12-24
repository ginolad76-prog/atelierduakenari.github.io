// Uji SQL Kuesioner klien di PGlite lokal (tidak menyentuh Supabase asli). Jalankan: node produk/pesanan/supabase/uji-kuesioner.mjs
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
await db.exec(readFileSync(`${proj}/produk/cek-barang/supabase/cek-barang.sql`, 'utf8'));
await db.exec(readFileSync(`${proj}/produk/kru-acara/supabase/kru-acara.sql`, 'utf8'));
await db.exec(readFileSync(new URL('pesanan.sql', import.meta.url), 'utf8'));
const sql = readFileSync(new URL('kuesioner.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]);
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];
const gagal = (janji, pola) => assert.rejects(janji, pola);
const hari = (n) => (new Date(Date.now() + 8 * 3600e3 + n * 86400e3)).toISOString().slice(0, 10);

const E = await satu(pem, `insert into events(slug, style, config, status, owner) values ('rina-fajar','jawa','{}','live',$1) returning id`, [P]);
const E2 = await satu(pem, `insert into events(slug, style, config, status, owner) values ('acara-dekat','jawa','{}','live',$1) returning id`, [P]);
const ps = await satu(pem, `select pesanan_buat($1,'Rina','081234567890',$2,5000000,0)`, [E, hari(60)]);
const ps2 = await satu(pem, `select pesanan_buat($1,'Dewi',null,$2,1000000,0)`, [E2, hari(2)]);
const tok = await satu(pem, `select token from pesanan where id = $1`, [ps]);
const tok2 = await satu(pem, `select token from pesanan where id = $1`, [ps2]);
const simpan = (t, isi) => satu(anon, `select kuesioner_simpan($1, $2)`, [t, JSON.stringify(isi)]);
const klien = (t) => satu(anon, `select kuesioner_klien($1)`, [t]);

// sakelar bawaan MATI
let k = await klien(tok);
assert.equal(k.kuesioner, false); assert.equal(k.portal, false); assert.equal(k.isi, null); assert.equal(k.kunci, false);
await gagal(simpan(tok, { gedung: 'x' }), /belum dibuka/);
assert.equal(await klien('salah'), null);
await pem(`update uang_aturan set kuesioner_aktif = true, portal_aktif = true`);

// simpan sebagian, lalu lengkap; normalisasi WA; teks dipotong; kolom asing diabaikan
assert.equal(await simpan(tok, { gedung: 'Gedung Bumi Sempaja' }), 'tersimpan');
assert.equal((await klien(tok)).isi.gedung, 'Gedung Bumi Sempaja');
await simpan(tok, { narahubung_nama: 'Om Budi', narahubung_wa: '+62 812-1111-2222', gedung: 'Gedung Bumi Sempaja', peta: 'https://maps.app.goo.gl/abc',
  jam_masuk: '08:00', jam_mulai: '10.00'.replace('.', ':'), jam_selesai: '14:00', tamu: '400 orang', listrik: 'ada', sinyal: 'lemah',
  vendor: 'x'.repeat(900), izin_portofolio: 'tanpa_wajah', pesanan_id: '00000000-0000-0000-0000-000000000000', disalin: '2020-01-01' });
k = (await klien(tok)).isi;
assert.equal(k.narahubung_wa, '081211112222'); assert.equal(k.tamu, 400); assert.equal(k.vendor.length, 500); assert.equal(k.jam_mulai, '10:00:00');
assert.equal(k.pesanan_id, undefined);
assert.equal(await satu(pem, `select disalin from kuesioner`), null);
await gagal(simpan(tok, { peta: 'javascript:alert(1)' }), /https/);
await gagal(simpan(tok, { narahubung_wa: '12' }), /WhatsApp/);
await gagal(simpan(tok, { jam_masuk: 'jam 8' }), /Jam/);
await gagal(simpan(tok, { tamu: '0' }), /tamu/);
await gagal(simpan(tok, { listrik: 'banyak' }), /Pilihan/);
await gagal(simpan(tok, [1, 2]), /tidak terbaca/);
await gagal(simpan('x'.repeat(36), {}), /tidak dikenali/);

// dikunci H-2 dan saat batal
assert.equal((await klien(tok2)).kunci, true);
await gagal(simpan(tok2, { gedung: 'x' }), /dikunci/);

// hak: anon & bukan pemilik tidak bisa membaca/menulis tabel
await gagal(anon(`select * from kuesioner`), /permission/);
assert.equal((await lain(`select * from kuesioner`)).length, 0);
await gagal(pem(`update kuesioner set gedung = 'y'`), /permission/);
await gagal(pem(`insert into kuesioner(pesanan_id) values ($1)`, [ps2]), /permission/);
await gagal(lain(`select kuesioner_salin($1)`, [ps]), /Hanya pemilik/);
await gagal(anon(`select kuesioner_salin($1)`, [ps]), /permission|Hanya pemilik/);
await gagal(pem(`select kuesioner_salin($1)`, [ps2]), /belum mengisi/);

// salin ke brief: isi kolom kosong, yang sudah terisi tidak ditimpa
await pem(`insert into kru_brief(event_id, tempat, jam_masuk) values ($1, 'Gedung Lama', '07:00')`, [E]);
const hasil = await satu(pem, `select kuesioner_salin($1)`, [ps]);
const br = (await pem(`select * from kru_brief where event_id = $1`, [E]))[0];
assert.equal(br.tempat, 'Gedung Lama'); assert.equal(br.jam_masuk, '07:00:00');
assert.equal(br.pj_nama, 'Om Budi'); assert.equal(br.pj_wa, '081211112222'); assert.equal(br.jam_bongkar, '14:00:00');
assert.equal(br.sinyal, 'lemah'); assert.match(br.colokan, /ada listrik/); assert.equal(br.peta, 'https://maps.app.goo.gl/abc');
assert.deepEqual(hasil.beda.map((x) => x.label).sort(), ['Jam masuk gedung', 'Tempat']);
assert.ok(hasil.diisi.includes('Penanggung jawab'));
assert.notEqual(await satu(pem, `select disalin from kuesioner`), null);
// salin ulang: tidak ada yang baru diisi
assert.equal((await satu(pem, `select kuesioner_salin($1)`, [ps])).diisi.length, 0);

// pesanan batal → terkunci
await pem(`select pesanan_batal($1, true)`, [ps]);
await gagal(simpan(tok, { gedung: 'x' }), /dibatalkan|dikunci/);

// BATAL bersih, pesanan tetap
await db.exec(readFileSync(new URL('BATAL-kuesioner.sql', import.meta.url), 'utf8'));
assert.equal(await satu(pem, `select count(*)::int from pesanan`), 2);
assert.equal(await satu(pem, `select to_regclass('public.kuesioner')::text`), null);
assert.equal(await satu(pem, `select count(*)::int from information_schema.columns where table_name = 'uang_aturan' and column_name like '%_aktif'`), 0);
console.log('uji kuesioner: semua lulus');
