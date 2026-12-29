// Uji cek-barang-2.sql (riwayat + Kembalikan, urutan, satuan) di PGlite lokal, tidak menyentuh Supabase asli.
// Jalankan: node produk/cek-barang/supabase/uji-2.mjs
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
const sql = readFileSync(new URL('cek-barang.sql', import.meta.url), 'utf8');
await db.exec(sql);
const sql2 = readFileSync(new URL('cek-barang-2.sql', import.meta.url), 'utf8');
await db.exec(sql2);
await db.exec(sql2); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]); // P = pemilik pertama
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];

const mentah = () => satu(pem, `select cb_riwayat_daftar()`);
const gabung = (p, k) => Object.fromEntries(p.map((x) => [x.kunci, x[k]]));
const daftar = async () => (await mentah()).map((r) => ({ ...r, dari: r.dikembalikan_dari, nama: r.judul, sebelum: gabung(r.perubahan, 'sebelum'), sesudah: gabung(r.perubahan, 'sesudah') }));
const kembali = (id, f = pem) => f(`select cb_riwayat_kembalikan($1)`, [id]);
const baris = async (t, id) => (await pem(`select * from ${t} where id = $1`, [id]))[0];

// isi draf dari pemasangan tidak ikut tercatat
assert.equal((await daftar()).length, 0);

// ubah barang: tercatat isi lama dan baru, lalu Kembalikan
const t1 = await satu(pem, `insert into cb_tas(nama, urut) values ('Tas A', 90) returning id`);
const t2 = await satu(pem, `insert into cb_tas(nama, urut) values ('Tas B', 91) returning id`);
const b = await satu(pem, `insert into cb_barang(tas_id, nama, jumlah) values ($1,'iPad',2) returning id`, [t1]);
await pem(`update cb_barang set nama = 'iPda', jumlah = 5 where id = $1`, [b]);
let r = (await daftar())[0];
assert.equal(r.jenis, 'barang'); assert.equal(r.tas, 'Tas A');
assert.deepEqual([r.sebelum, r.sesudah], [{ nama: 'iPad', jumlah: 2 }, { nama: 'iPda', jumlah: 5 }]);
const salah = r.id;
// bentuk jawaban bersama semua layar riwayat
assert.equal(r.oleh, 'Pemilik'); assert.ok(r.pada);
assert.deepEqual(r.perubahan[0], { kunci: 'nama', nama: 'Nama', sebelum: 'iPad', sesudah: 'iPda', sekarang: 'iPda' });
await pem(`update cb_barang set nama = 'iPad Pro' where id = $1`, [b]);
assert.equal((await mentah()).find((q) => q.id === salah).perubahan[0].sekarang, 'iPad Pro'); // layar bisa bilang: sekarang iPad Pro, jadi iPad
await kembali((await daftar())[0].id);
await kembali(salah);
let x = await baris('cb_barang', b);
assert.deepEqual([x.nama, x.jumlah], ['iPad', 2]);

// Kembalikan ikut tercatat dan bisa dibatalkan; ditekan dua kali tidak menambah baris
r = (await daftar())[0];
assert.equal(r.dari, salah);
const n = (await daftar()).length;
await kembali(salah);
assert.equal((await daftar()).length, n);
await kembali(r.id);
assert.equal((await baris('cb_barang', b)).nama, 'iPda');
await kembali(salah);

// hanya bagian yang berubah saat itu yang kembali; ubahan lain sesudahnya tetap
await pem(`update cb_barang set catatan = 'ada stiker' where id = $1`, [b]);
await kembali(r.id);
x = await baris('cb_barang', b);
assert.deepEqual([x.nama, x.catatan], ['iPda', 'ada stiker']);

// simpan tanpa ubahan dan ganti urutan tidak memenuhi riwayat
const n2 = (await daftar()).length;
await pem(`update cb_barang set catatan = 'ada stiker' where id = $1`, [b]);
await pem(`select cb_urutkan('tas', $1)`, [[t2, t1]]);
assert.equal((await daftar()).length, n2);
assert.ok((await baris('cb_tas', t2)).urut < (await baris('cb_tas', t1)).urut);
await assert.rejects(pem(`select cb_urutkan('kru', $1)`, [[t1]]), /tidak bisa diurutkan/);

// pindah tas, lalu Kembalikan; ditolak jelas bila tas asalnya sudah diarsipkan
await pem(`update cb_barang set tas_id = $2 where id = $1`, [b, t2]);
r = (await daftar())[0];
assert.deepEqual([r.sebelum.tas_id, r.sesudah.tas_id], ['Tas A', 'Tas B']);
const pindah = r.id;
await pem(`update cb_tas set arsip = true where id = $1`, [t1]);
await assert.rejects(kembali(pindah), /Kembalikan tasnya dulu/);
await pem(`update cb_tas set arsip = false where id = $1`, [t1]);
await kembali(pindah);
assert.equal((await baris('cb_barang', b)).tas_id, t1);

// batal menambah = diarsipkan / tidak dipakai, bukan dihapus (null = belum ada)
const b2 = await satu(pem, `insert into cb_barang(tas_id, nama) values ($1,'Salah') returning id`, [t1]);
r = (await mentah())[0];
assert.deepEqual([r.perubahan[0].sebelum, r.perubahan[0].sesudah, r.perubahan[0].sekarang], [null, 'Salah', 'Salah']);
await kembali(r.id);
assert.equal((await mentah()).find((q) => q.id === r.id).perubahan[0].sekarang, null);
assert.equal((await baris('cb_barang', b2)).arsip, true);
const j = await satu(pem, `insert into cb_jadwal(nama) values ('Salah') returning id`);
await kembali((await daftar())[0].id);
assert.equal((await baris('cb_jadwal', j)).aktif, false);

// checklist (jadwal) tercatat juga
await pem(`update cb_jadwal set harian = true where id = $1`, [j]);
r = (await daftar())[0];
assert.deepEqual([r.jenis, r.sebelum, r.sesudah], ['jadwal', { harian: false }, { harian: true }]);

// satuan sampai ke HP kru; terlalu panjang ditolak
await pem(`update cb_barang set satuan = 'pcs' where id = $1`, [b]);
const kode = await satu(pem, `select cb_kru_baru('Kru')`);
const d = await satu(anon, `select cb_data($1)`, [kode]);
assert.equal(d.tas.find((t) => t.id === t1).barang.find((y) => y.id === b).satuan, 'pcs');
await assert.rejects(pem(`update cb_barang set satuan = 'satuan yang kepanjangan' where id = $1`, [b]), /check/);

// sakelar: mati = kru melihat pesan pemilik, bisa dikembalikan; hanya pemilik, barisnya tidak bisa ditambah
assert.equal(d.tutup, null);
await pem(`select cb_setelan_simpan(false, 'Libur dulu ya')`);
assert.equal((await satu(anon, `select cb_data($1)`, [kode])).tutup, 'Libur dulu ya');
r = (await daftar())[0];
assert.deepEqual([r.jenis, r.nama, r.sesudah.nyala], ['setelan', 'Cek Barang', false]);
for (const f of [lain, anon]) await assert.rejects(f(`select cb_setelan_simpan(true, '')`), /Khusus pemilik|permission denied/);
await assert.rejects(pem(`update cb_setelan set nyala = true`), /permission denied/);
assert.equal((await satu(anon, `select cb_data($1)`, [kode])).tutup, 'Libur dulu ya');
await assert.rejects(anon(`select * from cb_setelan`), /permission denied/);
await assert.rejects(pem(`insert into cb_setelan(nyala) values (true)`), /permission denied/);
await kembali(r.id);
assert.equal((await satu(anon, `select cb_data($1)`, [kode])).tutup, null);

// hak: pengunjung dan akun lain ditolak; tabel riwayat tidak bisa disentuh langsung, pemilik pun tidak
for (const f of [anon, lain]) {
  await assert.rejects(f(`select cb_riwayat_daftar()`), /Khusus pemilik|permission denied/);
  await assert.rejects(kembali(salah, f), /Khusus pemilik|permission denied/);
  await assert.rejects(f(`select cb_urutkan('tas', $1)`, [[t1]]), /Khusus pemilik|permission denied/);
}
for (const q of [`select * from cb_riwayat`, `delete from cb_riwayat`, `insert into cb_riwayat(jenis, baris) values ('tas', gen_random_uuid())`]) await assert.rejects(pem(q), /permission denied/);
await assert.rejects(kembali(999999), /tidak ditemukan/);

// pembatal: data tetap, simpan barang tetap jalan, cb_data kembali seperti semula
await db.exec(readFileSync(new URL('BATAL-cek-barang-2.sql', import.meta.url), 'utf8'));
await pem(`update cb_barang set nama = 'iPad lagi' where id = $1`, [b]);
assert.equal((await satu(anon, `select cb_data($1)`, [kode])).tas.find((t) => t.id === t1).barang.find((y) => y.id === b).satuan, undefined);
await assert.rejects(pem(`select cb_riwayat_daftar()`), /does not exist|permission denied/);
await db.exec(sql2);
assert.ok((await daftar()).length > 0); // pasang lagi: riwayat lama masih ada
console.log('cek-barang-2 SQL: semua uji lulus');
