// Uji SQL Pesanan & Uang di PGlite lokal (tidak pernah menyentuh Supabase asli). Jalankan: node produk/pesanan/supabase/uji.mjs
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
const sql = readFileSync(new URL('pesanan.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]); // P = pemilik pertama
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];
const gagal = (janji, pola) => assert.rejects(janji, pola);
const hari = (n) => (new Date(Date.now() + 8 * 3600e3 + n * 86400e3)).toISOString().slice(0, 10);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]).toString('base64');

const E = await satu(pem, `insert into events(slug, style, config, status, owner) values ('rina-fajar','jawa',$1,'live',$2) returning id`, [JSON.stringify({ names: ['Rina', 'Fajar'] }), P]);
const E2 = await satu(pem, `insert into events(slug, style, config, status, owner) values ('acara-dua','jawa','{}','live',$1) returning id`, [P]);

// aturan: contoh bawaan, hanya pemilik
assert.equal(await satu(pem, `select contoh from uang_aturan`), true);
await gagal(anon(`select * from uang_aturan`), /permission/);
assert.equal((await lain(`select * from uang_aturan`)).length, 0);
await pem(`update uang_aturan set dp_persen = 30, lunas_hari = 7, tahan_hari = 3, rekening = 'BCA 123 a.n. Atelier', contoh = false`);

// buat pesanan: DP 30% kunci tanggal, pelunasan H-7, jaminan
await gagal(lain(`select pesanan_buat($1,'Rina','0812-3456-7890',$2,5000000,500000)`, [E, hari(60)]), /Hanya pemilik/);
await gagal(pem(`insert into pesanan(event_id, klien_nama, tanggal_acara, total) values ($1,'x',$2,1)`, [E, hari(60)]), /permission/);
const ps = await satu(pem, `select pesanan_buat($1,'Rina','0812-3456-7890',$2,5000000,500000)`, [E, hari(60)]);
const pes = (await pem(`select * from pesanan where id = $1`, [ps]))[0];
assert.equal(pes.status, 'ditahan'); assert.equal(pes.klien_wa, '081234567890'); assert.equal(pes.token.length, 36);
assert.equal(pes.ditahan_sampai.toISOString().slice(0, 10), hari(3));
const tg = await pem(`select * from tagihan where pesanan_id = $1 order by jatuh_tempo, jenis`, [ps]);
assert.deepEqual(tg.map((t) => [t.jenis, Number(t.jumlah)]).sort(), [['dp', 1500000], ['jaminan', 500000], ['pelunasan', 3500000]].sort());
const DP = tg.find((t) => t.jenis === 'dp'), LN = tg.find((t) => t.jenis === 'pelunasan'), JM = tg.find((t) => t.jenis === 'jaminan');
assert.equal(LN.jatuh_tempo.toISOString().slice(0, 10), hari(53));
assert.match(DP.nomor, /^INV-\d{4}-\d{4}$/);
assert.notEqual(DP.nomor, LN.nomor);
await gagal(pem(`update tagihan set nomor = 'INV-X' where id = $1`, [DP.id]), /permission/);
await gagal(pem(`update pesanan set status = 'lunas' where id = $1`, [ps]), /permission/);
await gagal(pem(`delete from pembayaran`), /permission/);
await gagal(pem(`select pesanan_buat($1,'Rina',null,$2,1,0)`, [E, hari(60)]), /duplicate|unique/); // satu pesanan per acara

// klien: token salah = tidak ada; token benar = invoice tanpa data lain
assert.equal(await satu(anon, `select pesanan_klien('salah')`), null);
assert.equal(await satu(anon, `select pesanan_klien($1)`, ['0'.repeat(36)]), null);
const k = await satu(anon, `select pesanan_klien($1)`, [pes.token]);
assert.equal(k.klien, 'Rina'); assert.equal(k.acara, 'Rina & Fajar'); assert.equal(k.tagihan.length, 3); assert.equal(k.rekening, 'BCA 123 a.n. Atelier');
assert.match(k.aturan_batal, /DP hangus/);
await gagal(anon(`select * from pesanan`), /permission/);
await gagal(anon(`select pesanan_buat($1,'x',null,$2,1,0)`, [E2, hari(9)]), /permission|Hanya pemilik/);
await gagal(anon(`select bayar_foto($1)`, [DP.id]), /permission|Hanya pemilik/);

// bukti: tagihan pesanan lain / foto bukan gambar / jumlah kosong ditolak
const ps2 = await satu(pem, `select pesanan_buat($1,'Lain',null,$2,1000000,0)`, [E2, hari(20)]);
const tgLain = await satu(pem, `select id from tagihan where pesanan_id = $1 limit 1`, [ps2]);
await gagal(anon(`select bayar_bukti($1,$2,100,$3)`, [pes.token, tgLain, JPG]), /tidak dikenali/);
await gagal(anon(`select bayar_bukti($1,$2,100,$3)`, [pes.token, DP.id, Buffer.from('<svg onload=alert(1)>'.repeat(100)).toString('base64')]), /tidak terbaca/);
await gagal(anon(`select bayar_bukti($1,$2,null,$3)`, [pes.token, DP.id, JPG]), /jumlah/);
await gagal(anon(`select bayar_bukti($1,$2,100,'%%%')`, [pes.token, DP.id]), /tidak terbaca/);
assert.equal(await satu(anon, `select bayar_bukti($1,$2,1500000,$3)`, [pes.token, DP.id, JPG]), 'menunggu');
for (let i = 0; i < 4; i++) await satu(anon, `select bayar_bukti($1,$2,1,$3)`, [pes.token, LN.id, JPG]);
await gagal(anon(`select bayar_bukti($1,$2,1,$3)`, [pes.token, LN.id, JPG]), /masih dicek/); // maks 5 menunggu

// pemilik memutus: cocok → kuitansi + tanggal terkunci; ditolak tanpa kuitansi; ulangi = sama
const [b1, ...sisa] = (await pem(`select id from pembayaran order by dibuat, jumlah desc`)).map((r) => r.id);
assert.equal((await satu(pem, `select bayar_foto($1)`, [b1])).length > 1000, true);
await gagal(lain(`select bayar_putus($1, true)`, [b1]), /Hanya pemilik/);
assert.equal(await satu(pem, `select bayar_putus($1, true)`, [b1]), 'cocok');
assert.equal(await satu(pem, `select bayar_putus($1, false)`, [b1]), 'cocok', 'putusan bisa diubah');
assert.equal(await satu(pem, `select status from pesanan where id = $1`, [ps]), 'terkunci');
assert.match(await satu(pem, `select nomor_kuitansi from pembayaran where id = $1`, [b1]), /^KW-\d{4}-0001$/);
for (const b of sisa) assert.equal(await satu(pem, `select bayar_putus($1, false, 'Jumlah tidak sesuai')`, [b]), 'ditolak');
assert.equal(await satu(pem, `select count(*)::int from pembayaran where status = 'ditolak' and nomor_kuitansi is null`), 4);

// pelunasan + jaminan dicatat tunai → lunas; klien melihat kuitansi
assert.match(await satu(pem, `select bayar_catat($1, 3500000, 'tunai')`, [LN.id]), /^KW-/);
assert.equal(await satu(pem, `select status from pesanan where id = $1`, [ps]), 'terkunci');
await satu(pem, `select bayar_catat($1, 500000, 'transfer', 'BCA')`, [JM.id]);
assert.equal(await satu(pem, `select status from pesanan where id = $1`, [ps]), 'lunas');
const k2 = await satu(anon, `select pesanan_klien($1)`, [pes.token]);
assert.equal(k2.status, 'lunas'); assert.ok(k2.tagihan.every((t) => t.masuk >= t.jumlah));
assert.equal(k2.tagihan.flatMap((t) => t.bayar).filter((b) => b.kuitansi).length, 3);
assert.equal(JSON.stringify(k2).includes('bukti'), false, 'foto bukti ikut terkirim ke klien');

// tagihan tambahan membuka lagi status; batal & aktifkan lagi
await satu(pem, `select tagihan_tambah($1,'Jam tambahan 1 jam',250000,$2)`, [ps, hari(60)]);
assert.equal(await satu(pem, `select status from pesanan where id = $1`, [ps]), 'terkunci');
assert.equal(await satu(pem, `select pesanan_batal($1, true)`, [ps2]), 'batal');
await gagal(anon(`select bayar_bukti(token,(select id from tagihan where pesanan_id = $1 limit 1),100,$2) from pesanan where id = $1`, [ps2, JPG]), /permission|dibatalkan/);
assert.equal(await satu(pem, `select pesanan_batal($1, false)`, [ps2]), 'ditahan');

// BATAL bersih
await db.exec(readFileSync(new URL('BATAL-pesanan.sql', import.meta.url), 'utf8'));
assert.equal(await satu(pem, `select count(*)::int from pg_tables where tablename in ('pesanan','tagihan','pembayaran','uang_aturan')`), 0);
assert.equal(await satu(pem, `select count(*)::int from pg_proc where proname like 'uang\\_\\_%' or proname like 'pesanan\\_%' or proname like 'bayar\\_%' or proname = 'tagihan_tambah'`), 0);
console.log('Pesanan & Uang: semua uji lolos');
