// Uji SQL Kru Acara di PGlite lokal (tidak pernah menyentuh Supabase asli). Jalankan: node produk/kru-acara/supabase/uji.mjs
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
const sql = readFileSync(new URL('kru-acara.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]); // P = pemilik pertama
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];
const gagal = async (janji, pola) => { await assert.rejects(janji, pola); };
const hari = (n) => (new Date(Date.now() + 8 * 3600e3 + n * 86400e3)).toISOString().slice(0, 10); // tanggal WITA + n hari

// pemilik: acara (H+5, H+1, hari ini, H-3), kru (kode), tas
const acara = async (slug, d) => satu(pem, `insert into events(slug, style, config, status, owner) values ($1,'jawa',$2,'live',$3) returning id`, [slug, JSON.stringify({ names: ['Rina', 'Fajar'], date: `${d}T16:00` }), P]);
const [E5, E1, E0, Elalu] = [await acara('acara-lima', hari(5)), await acara('acara-besok', hari(1)), await acara('acara-kini', hari(0)), await acara('acara-lalu', hari(-3))];
const kodeA = await satu(pem, `select cb_kru_baru('Dimas')`), kodeB = await satu(pem, `select cb_kru_baru('Sari')`);
const [A, B] = (await pem(`select id from cb_kru order by nama`)).map((r) => r.id); // Dimas, Sari
await pem(`update cb_kru set asal = 'koi', wa = '6281234567890' where id = $1`, [B]);
const tas = await satu(pem, `insert into cb_tas(nama) values ('Tas Booth 1') returning id`);
for (const e of [E5, E1, E0, Elalu]) await pem(`insert into kru_brief(event_id, tempat, lat, lng, kumpul, pakaian, pj_nama, pj_wa, tas, nilai_acara) values ($1,'Gedung contoh',-0.5,117.15,'15:30','Hitam','Pemilik','6281111111111',$2,3500000)`, [e, [tas]]);
const tugas = async (e, k, peran = 'booth', honor = 150000) => satu(pem, `insert into kru_tugas(event_id, kru_id, peran, honor) values ($1,$2,$3,$4) returning id`, [e, k, peran, honor]);
const [T5, T1, T0, Tlalu, TB] = [await tugas(E5, A), await tugas(E1, A), await tugas(E0, A), await tugas(Elalu, A), await tugas(E1, B, 'buku_tamu', 125000)];
await pem(`update kru_tugas set status = 'diterima', dibayar = now() where id = $1`, [Tlalu]);

// tabel tertutup untuk anon & akun lain; validasi kolom
await gagal(anon(`select * from kru_tugas`), /permission denied/);
assert.equal((await lain(`select * from kru_tugas`)).length, 0);
assert.equal((await lain(`select * from kru_brief`)).length, 0);
await gagal(lain(`insert into kru_tugas(event_id, kru_id, peran) values ($1,$2,'booth')`, [E5, A]), /row-level security/);
await gagal(pem(`insert into kru_tugas(event_id, kru_id, peran) values ($1,$2,'hacker')`, [E5, A]), /check/);
await gagal(pem(`update kru_brief set peta = 'javascript:alert(1)' where event_id = $1`, [E5]), /check/);

// kode salah / dicabut = error yang sama
await gagal(anon(`select kru_saya('salahsalah')`), /Kode kru salah/);
await gagal(anon(`select kru_saya(null)`), /Kode kru salah/);

// tawaran: tanpa brief, tanpa nama klien, tanpa nilai acara
let s = await satu(anon, `select kru_saya($1)`, [kodeA]);
assert.equal(s.nama, 'Dimas');
assert.deepEqual(s.tugas.map((t) => t.id), [T0, T1, T5]); // urut tanggal; acara lalu tidak tampil
assert.ok(s.tugas.every((t) => !t.brief));
assert.ok(!JSON.stringify(s).includes('Rina') && !JSON.stringify(s).includes('3500000'));
assert.equal(s.tugas.find((t) => t.id === T5).bisa_ubah, true);
assert.deepEqual(s.riwayat, [{ tanggal: hari(-3), peran: 'booth', honor: 150000, dibayar: true }]);
// Sari tidak melihat tugas Dimas
s = await satu(anon, `select kru_saya($1)`, [kodeB]);
assert.deepEqual(s.tugas.map((t) => t.id), [TB]);

// jawab: tugas orang lain = tidak ditemukan; terima; ubah jawaban hanya sampai H-2
await gagal(anon(`select kru_jawab($1,$2,true)`, [kodeB, T5]), /tidak ditemukan/);
assert.equal(await satu(anon, `select kru_jawab($1,$2,true)`, [kodeA, T5]), 'diterima');
assert.equal(await satu(anon, `select kru_jawab($1,$2,true)`, [kodeA, T5]), 'diterima'); // kirim ulang
assert.equal(await satu(anon, `select kru_jawab($1,$2,false)`, [kodeA, T5]), 'ditolak');  // H-5: boleh ubah
assert.equal(await satu(anon, `select kru_jawab($1,$2,true)`, [kodeA, T5]), 'diterima');
assert.equal(await satu(anon, `select kru_jawab($1,$2,true)`, [kodeA, T1]), 'diterima');   // jawaban pertama H-1 boleh
await gagal(anon(`select kru_jawab($1,$2,false)`, [kodeA, T1]), /tidak bisa diubah/);       // mengubahnya tidak
assert.equal(await satu(anon, `select kru_jawab($1,$2,true)`, [kodeA, T0]), 'diterima');

// brief hanya terbuka H-1..H+1 dan tanpa nilai acara/koordinat
s = await satu(anon, `select kru_saya($1)`, [kodeA]);
const t1 = s.tugas.find((t) => t.id === T1), t5 = s.tugas.find((t) => t.id === T5);
assert.equal(t1.brief.acara, 'Rina & Fajar');
assert.deepEqual(t1.brief.tas, [{ id: tas, nama: 'Tas Booth 1' }]);
assert.equal(t5.brief, undefined);
assert.ok(!JSON.stringify(s).includes('3500000') && !JSON.stringify(s).includes('117.15'));

// absen: di luar jendela ditolak; di lokasi tercatat sekali; jarak dalam meter
await gagal(anon(`select kru_sampai($1,$2,-0.5,117.15)`, [kodeA, T5]), /tidak ditemukan/);
await gagal(anon(`select kru_sampai($1,$2,-0.5,117.15)`, [kodeB, T0]), /tidak ditemukan/);
let a = await satu(anon, `select kru_sampai($1,$2,-0.5001,117.15,$3)`, [kodeA, T0, new Date(Date.now() - 3600e3).toISOString()]);
assert.ok(a.jarak >= 5 && a.jarak <= 20, `jarak ${a.jarak}`);
assert.ok(a.sampai_hp);
const ulang = await satu(anon, `select kru_sampai($1,$2,-0.6,117.3)`, [kodeA, T0]);
assert.equal(ulang.jarak, a.jarak); // absen kedua tidak menimpa
a = await satu(anon, `select kru_sampai($1,$2,null,null,'2000-01-01')`, [kodeA, T1]); // GPS ditolak + jam HP ngawur
assert.equal(a.jarak, null); assert.equal(a.sampai_hp, null);

// laporan selesai (momen tutup): hanya setelah absen, hari H s.d. H+1; kirim ulang melengkapi
await gagal(anon(`select kru_lapor($1,$2,true,'')`, [kodeA, T1]), /setelah kamu absen/); // besok: belum hari H
await gagal(anon(`select kru_lapor($1,$2,null,'')`, [kodeA, T0]), /Pilih apakah/);
let lp = await satu(anon, `select kru_lapor($1,$2,false,$3)`, [kodeA, T0, 'Kabel HDMI\u0007 putus']);
assert.equal(lp.alat_ok, false);
const w1 = lp.laporan_waktu;
lp = await satu(anon, `select kru_lapor($1,$2,true,'Sudah diganti')`, [kodeA, T0]);
assert.equal(lp.alat_ok, true); assert.equal(lp.laporan_waktu, w1);
assert.equal(await satu(pem, `select laporan from kru_tugas where id = $1`, [T0]), 'Sudah diganti');
await gagal(anon(`select kru_lapor($1,$2,true,'')`, [kodeB, T0]), /tidak ditemukan/);
s = await satu(anon, `select kru_saya($1)`, [kodeA]);
assert.equal(s.tugas.find((t) => t.id === T0).brief.alat_ok, true);

// cek lokasi + lini masa tampil di brief kru
await pem(`update kru_brief set jam_masuk = '13:00', jam_mulai = '18:30', jam_bongkar = '21:30', colokan = '2 colokan dekat panggung', sinyal = 'lemah', posisi = 'kiri pintu masuk' where event_id = $1`, [E0]);
s = await satu(anon, `select kru_saya($1)`, [kodeA]);
const br = s.tugas.find((t) => t.id === T0).brief;
assert.equal(br.jam_masuk, '13:00'); assert.equal(br.jam_bongkar, '21:30'); assert.equal(br.sinyal, 'lemah'); assert.equal(br.posisi, 'kiri pintu masuk');

// checklist persiapan: dari paket, hanya pemilik, tidak dobel
await gagal(anon(`select * from persiapan`), /permission/);
await gagal(anon(`select persiapan_isi($1)`, [E0]), /permission|Hanya pemilik/);
const umum = await satu(pem, `select persiapan_isi($1)`, [E0]);
await pem(`update events set config = config || '{"paket":{"ipadbooth-acara":{"pilihan":"stand"},"kuis-pengantin":{"pilihan":"standar"}}}' where id = $1`, [E1]);
const lengkap = await satu(pem, `select persiapan_isi($1)`, [E1]);
assert.equal(lengkap, umum + 2);
assert.equal(await satu(pem, `select persiapan_isi($1)`, [E1]), 0);
assert.ok((await pem(`select judul from persiapan where event_id = $1 and layanan = 'kuis-pengantin'`, [E1])).length === 1);
assert.equal((await lain(`select * from persiapan`)).length, 0);

// dibatalkan pemilik = hilang dari HP seketika; kode dicabut = tidak bisa apa-apa
await pem(`update kru_tugas set status = 'batal' where id = $1`, [T5]);
s = await satu(anon, `select kru_saya($1)`, [kodeA]);
assert.ok(!s.tugas.some((t) => t.id === T5));
await gagal(anon(`select kru_jawab($1,$2,true)`, [kodeA, T5]), /tidak ditemukan/);
await pem(`update cb_kru set aktif = false where id = $1`, [A]);
await gagal(anon(`select kru_saya($1)`, [kodeA]), /Kode kru salah/);

// fungsi internal tertutup
await gagal(anon(`select kru__siapa($1)`, [kodeB]), /permission denied/);
await gagal(anon(`select kru__tugas($1,$2)`, [B, TB]), /permission denied/);

// batalkan bersih
await db.exec(readFileSync(new URL('BATAL-kru-acara.sql', import.meta.url), 'utf8'));
assert.equal(await satu(pem, `select count(*)::int from information_schema.tables where table_name like 'kru\\_%'`), 0);
console.log('Kru Acara: semua uji lolos');
