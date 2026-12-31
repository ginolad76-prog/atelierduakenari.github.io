// Uji SQL Panduan kru di PGlite lokal (tidak menyentuh Supabase asli). Jalankan: node produk/kru-acara/supabase/uji-panduan.mjs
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
await db.exec(readFileSync(new URL('kru-acara.sql', import.meta.url), 'utf8'));
const sql = readFileSync(new URL('panduan.sql', import.meta.url), 'utf8');
await db.exec('alter default privileges in schema public grant execute on functions to anon, authenticated; alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;'); // seperti project asli
await db.exec(sql);
await db.exec(sql); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]); // P = pemilik pertama
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];
const gagal = async (janji, pola) => { await assert.rejects(janji, pola); };
let n = 0; const ya = (a, b) => { assert.deepEqual(a, b); n++; }, tolak = async (j, p) => { await gagal(j, p); n++; };
const kodeA = await satu(pem, `select cb_kru_baru('Dimas')`), kodeB = await satu(pem, `select cb_kru_baru('Sari')`);
const G = 'data:image/webp;base64,AAAA';
await db.exec(`insert into panduan_topik(hal, judul, urut, versi, versi_lama) values ('cek-tas','Cek tas',2,2,1), ('terima','Terima tugas',1,1,null), ('kosong','Belum ada isi',3,1,null);
  insert into panduan_langkah(hal, versi, langkah, kalimat, gambar) values ('cek-tas',1,1,'Lama','${G}'), ('terima',1,1,'T1','${G}');
  insert into panduan_langkah(hal, versi, langkah, gagal, kalimat, gambar) select 'cek-tas', 2, g, g > 5, 'L' || g, '${G}' from generate_series(1, 20) g`);
const buka = (kode, hal = null, l = 0, f = anon) => satu(f, `select panduan_buka($1,$2,$3) r`, [kode, hal, l]);

await tolak(buka(kodeA), /sedang ditutup/);                                           // bawaan mati
ya((await buka(null, 'cek-tas', 1, pem)).kalimat, 'L1');                              // pemilik memeriksa dulu sebelum menyalakan
for (const f of [anon, lain]) await tolak(f(`select panduan_sakelar(true)`), /permission denied|Khusus pemilik/);
await pem(`select panduan_sakelar(true)`);
await tolak(buka(null), /Kode kru salah/); await tolak(buka(''), /Kode kru salah/); await tolak(buka('salah123'), /Kode kru salah/);
await tolak(buka(null, 'cek-tas', 1, lain), /Kode kru salah/);                        // akun lain (member Kolam Koi) tanpa kode
const d = await buka(kodeA); ya([d.nama, d.topik.map((t) => t.hal)], ['Dimas', ['terima', 'cek-tas']]); // urut, topik tanpa isi tidak tampil
const t = await buka(kodeA, 'cek-tas'); ya([t.langkah.length, t.langkah[4], t.langkah[5], 'kalimat' in t], [20, false, true, false]);
ya((await buka(kodeA, 'cek-tas', 1)).kalimat, 'L1');                                  // versi yang dipakai, satu langkah saja
await tolak(buka(kodeA, 'rahasia'), /tidak ditemukan/); await tolak(buka(kodeA, 'cek-tas', 99), /tidak ditemukan/); await tolak(buka(kodeA, `x' or 1=1--`), /tidak ditemukan/);
for (const tb of ['panduan_setelan', 'panduan_topik', 'panduan_langkah', 'panduan_baca']) for (const f of [anon, lain, pem]) await tolak(f(`select * from ${tb}`), /permission denied/);
for (const q of [`panduan_lihat()`, `panduan_catat('cek-tas','x')`, `panduan_kembalikan('cek-tas','isi')`]) { await tolak(lain(`select ${q}`), /Khusus pemilik/); await tolak(anon(`select ${q}`), /permission denied/); }
// batas per jam, per orang; langkah yang sudah dibuka boleh diulang
await db.exec(`update panduan_setelan set batas_jam = 10`); for (let i = 2; i <= 10; i++) await buka(kodeA, 'cek-tas', i);
await tolak(buka(kodeA, 'cek-tas', 11), /Terlalu banyak/); ya((await buka(kodeA, 'cek-tas', 3)).kalimat, 'L3'); ya((await buka(kodeB, 'cek-tas', 11)).nama, 'Sari');
// catatan dan Kembalikan (dua kali = seperti semula)
await pem(`select panduan_catat('cek-tas','  Kunci di laci.  ')`); ya((await buka(kodeA, 'cek-tas')).catatan, 'Kunci di laci.');
await pem(`select panduan_catat('cek-tas','Kunci di laci.')`); ya((await satu(pem, `select panduan_lihat()`)).topik.find((x) => x.hal === 'cek-tas').catatan_lama, ''); // simpan yang sama tidak menimpa versi lama
await pem(`select panduan_kembalikan('cek-tas','catatan')`); ya((await buka(kodeA, 'cek-tas')).catatan, '');
await pem(`select panduan_kembalikan('cek-tas','catatan')`); ya((await buka(kodeA, 'cek-tas')).catatan, 'Kunci di laci.');
await pem(`select panduan_kembalikan('cek-tas','isi')`); ya([(await buka(kodeB, 'cek-tas', 1)).kalimat, (await buka(kodeB, 'cek-tas')).langkah.length], ['Lama', 1]);
await pem(`select panduan_kembalikan('cek-tas','isi')`); ya((await buka(kodeB, 'cek-tas', 1)).kalimat, 'L1');
await tolak(pem(`select panduan_kembalikan('terima','isi')`), /Belum ada versi/); await tolak(pem(`select panduan_kembalikan('terima','semua')`), /Pilih catatan/);
await tolak(pem(`select panduan_catat('cek-tas', repeat('x', 301))`), /300 huruf/); await tolak(pem(`select panduan_catat('tidak-ada','x')`), /tidak ditemukan/);
const v = await satu(pem, `select panduan_lihat()`); ya([v.nyala, v.baca.map((b) => b.nama).sort(), v.baca.find((b) => b.nama === 'Dimas').topik], [true, ['Dimas', 'Sari'], ['Cek tas']]);
// kode dicabut atau sakelar mati = langsung tertutup
await pem(`update cb_kru set aktif = false where nama = 'Dimas'`); await tolak(buka(kodeA, 'cek-tas', 1), /Kode kru salah/);
await pem(`select panduan_sakelar(false)`); await tolak(buka(kodeB, 'cek-tas', 1), /sedang ditutup/);
await tolak(db.exec(`insert into panduan_langkah(hal, versi, langkah, kalimat, gambar) values ('terima',1,2,'x','javascript:alert(1)')`), /check constraint/);
await db.exec(readFileSync(new URL('BATAL-panduan.sql', import.meta.url), 'utf8')); ya((await db.query(`select count(*)::int c from pg_class where relname like 'panduan%'`)).rows[0].c, 0);
ya(typeof await satu(anon, `select kru_saya($1)`, [kodeB]), 'object');                // Kru Acara tetap jalan
console.log(`LOLOS ${n} pemeriksaan panduan kru`);
