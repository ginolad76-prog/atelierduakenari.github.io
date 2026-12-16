// Uji SQL Calon Klien di PGlite lokal (tidak pernah menyentuh Supabase asli). Jalankan: node produk/pesanan/supabase/uji.mjs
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
await db.exec(readFileSync(`${proj}/produk/pesanan/supabase/pesanan.sql`, 'utf8')); // calon.sql butuh pesanan & uang_aturan (hadiah ajak teman)
const sql = readFileSync(new URL('calon.sql', import.meta.url), 'utf8');
await db.exec(sql);
await db.exec(sql); // aman diulang


const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]);
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), lain = (q, p) => sebagai('authenticated', L, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const satu = async (f, q, p) => Object.values((await f(q, p))[0])[0];
const gagal = (janji, pola) => assert.rejects(janji, pola);
const hari = (n) => (new Date(Date.now() + 8 * 3600e3 + n * 86400e3)).toISOString().slice(0, 10);
await pem(`select is_pemilik()`); await pem(`select klaim_pemilik_pertama()`).catch(() => {});
const kirim = (nama, wa, tgl = hari(90), lay = ['undangan-digital', 'ipadbooth-acara'], sumber = 'instagram', madu = '') =>
  satu(anon, `select tanya_kirim($1,$2,$3,'pernikahan',300,'Gedung <b>Wisma</b>',$4,'Halo\u0007 mau tanya',$5,$6)`, [nama, wa, tgl, lay, sumber, madu]);

// pengunjung: kirim, rapikan, tolak isian salah
assert.equal(await kirim(' <script>Rina</script>  Ayu ', '0812-3456-7890'), 'ok');
const r = (await pem(`select * from calon_klien`))[0];
assert.equal(r.nama, 'scriptRina/script Ayu'); assert.equal(r.wa, '6281234567890'); assert.equal(r.lokasi, 'Gedung bWisma/b');
assert.equal(r.tahap, 'baru'); assert.equal(r.sumber, 'instagram'); assert.deepEqual(r.layanan.sort(), ['ipadbooth-acara', 'undangan-digital']);
await gagal(kirim('A', '123'), /WhatsApp/);
await gagal(kirim('   ', '081299998888'), /Nama/);
await gagal(kirim('A', '081299998888', hari(-2)), /Tanggal/);
assert.equal(await kirim('Dobel', '0812-3456-7890'), 'ok'); // kirim ulang 10 menit: tidak disimpan dua kali
assert.equal(await kirim('Robot', '081277776666', hari(30), [], 'lain', 'isi'), 'ok'); // jebakan
assert.equal(await satu(pem, `select count(*)::int from calon_klien`), 1);
assert.equal(await kirim('Aneh', '081255554444', null, ['<x>', 'qr-digicam'], 'hacker'), 'ok');
const aneh = (await pem(`select * from calon_klien where nama = 'Aneh'`))[0];
assert.deepEqual(aneh.layanan, ['qr-digicam']); assert.equal(aneh.sumber, 'lain'); assert.equal(aneh.tanggal_acara, null);

// hak: anon & bukan pemilik tidak membaca
await gagal(anon(`select * from calon_klien`), /permission/);
assert.equal((await lain(`select * from calon_klien`)).length, 0);
await gagal(lain(`select calon_jadikan($1)`, [r.id]), /Hanya pemilik/);
await gagal(anon(`select calon_jadikan($1)`, [r.id]), /permission|Hanya pemilik/);

// ajak teman: kode per acara (pemilik saja, sekali), formulir dengan kode → sumber teman + tercatat dari acara mana
await pem(`insert into events(slug, style, status, config) values ('rina-fajar', 'jawa', 'live', '{"names":["Rína","Fajar"]}'), ('acara-angka', 'jawa', 'live', '{"names":["1"]}')`);
const evA = await satu(pem, `select id from events where slug = 'rina-fajar'`);
const kA = await satu(pem, `select ajak_kode_buat($1)`, [evA]);
assert.match(kA, /^RINA-\d{4}$/);
assert.equal(await satu(pem, `select ajak_kode_buat($1)`, [evA]), kA);                       // dipakai ulang
assert.match(await satu(pem, `select ajak_kode_buat(id) from events where slug = 'acara-angka'`), /^KENARI-\d{4}$/);
await gagal(anon(`select ajak_kode_buat($1)`, [evA]), /permission|Hanya pemilik/);
await gagal(lain(`select ajak_kode_buat($1)`, [evA]), /Hanya pemilik/);
await gagal(anon(`select * from ajak_kode`), /permission/);
assert.equal((await lain(`select * from ajak_kode`)).length, 0);
await gagal(pem(`insert into ajak_kode(event_id, kode) values ($1, 'AB-1234')`, [evA]), /permission/);
const kirimKode = (nama, wa, kode) => satu(anon, `select tanya_kirim($1,$2,null,'pernikahan',null,'',null,'','instagram','',$3)`, [nama, wa, kode]);
assert.equal(await kirimKode('Teman Rina', '081233334444', ` ${kA.toLowerCase()} `), 'ok');
const tA = (await pem(`select * from calon_klien where wa = '6281233334444'`))[0];
assert.equal(tA.ajak_event, evA); assert.equal(tA.ajak_kode, kA); assert.equal(tA.sumber, 'teman');
assert.equal(await kirimKode('Kode Salah', '081233335555', 'RINA-0000<script>'), 'ok');     // kode salah: tetap ok, tidak bocor
const tB = (await pem(`select * from calon_klien where wa = '6281233335555'`))[0];
assert.equal(tB.ajak_event, null); assert.equal(tB.sumber, 'instagram'); assert.equal(tB.ajak_kode, 'RINA-0000SCRIPT');
assert.equal(await kirim('Tanpa Kode', '081233336666'), 'ok');                              // panggilan lama 10 isian tetap jalan
assert.equal((await pem(`select ajak_kode from calon_klien where wa = '6281233336666'`))[0].ajak_kode, null);

// hadiah ajak teman: diskon teman 10% saat pesanan dibuat, voucher 30% terbit saat DP masuk, sekali pakai
const slT = await satu(pem, `select calon_jadikan($1)`, [tA.id]);
const evT = await satu(pem, `select id from events where slug = $1`, [slT]);
const info = await satu(pem, `select ajak_info($1)`, [evT]);
assert.equal(info.persen, 10); assert.equal(info.pengajak, 'Rína & Fajar'); assert.equal(info.kode, kA);
assert.equal(await satu(pem, `select ajak_info($1)`, [evA]), null);
await gagal(anon(`select ajak_info($1)`, [evT]), /permission|Hanya pemilik/);
await gagal(pem(`select ajak_pesanan_buat($1,'X',null,$2,1000000,0,true,'')`, [evA, hari(60)]), /tidak datang dari kode/);
const pT = await satu(pem, `select ajak_pesanan_buat($1,'Teman Rina','0812-3333-4444',$2,10000000,0,true,'')`, [evT, hari(90)]);
const psT = (await pem(`select * from pesanan where id = $1`, [pT]))[0];
assert.equal(Number(psT.total), 9000000); assert.match(psT.catatan, /Harga normal 10000000; diskon ajak teman 10% \(kode RINA-\d{4}\) -1000000/);
const dT = (await pem(`select * from ajak_hadiah where jenis = 'diskon_teman'`))[0];
assert.equal(Number(dT.nilai), 1000000); assert.equal(dT.pengajak_event, evA); assert.equal(dT.untuk_event, evT);
assert.equal(await satu(pem, `select count(*)::int from ajak_hadiah where jenis = 'voucher'`), 0);           // belum DP: belum ada voucher
const dpT = await satu(pem, `select id from tagihan where pesanan_id = $1 and jenis = 'dp'`, [pT]);
await pem(`select bayar_catat($1, (select jumlah from tagihan where id = $1), 'tunai')`, [dpT]);
const vc = (await pem(`select * from ajak_hadiah where jenis = 'voucher'`));
assert.equal(vc.length, 1); assert.match(vc[0].kode, /^VC-[A-Z0-9]{6}$/); assert.equal(vc[0].persen, 30); assert.equal(vc[0].pengajak_event, evA);
const pelT = await satu(pem, `select id from tagihan where pesanan_id = $1 and jenis = 'pelunasan'`, [pT]);
await pem(`select bayar_catat($1, (select jumlah from tagihan where id = $1), 'transfer')`, [pelT]);    // lunas: tidak terbit voucher kedua
assert.equal(await satu(pem, `select count(*)::int from ajak_hadiah where jenis = 'voucher'`), 1);
assert.equal((await satu(pem, `select voucher_cek($1)`, [` ${vc[0].kode.toLowerCase()} `])).persen, 30);
await gagal(pem(`select voucher_cek('VC-XXXXXX')`), /tidak ditemukan/);
await gagal(anon(`select * from ajak_hadiah`), /permission/);
assert.equal((await lain(`select * from ajak_hadiah`)).length, 0);
await gagal(pem(`update ajak_hadiah set nilai = 0`), /permission/);                                   // hanya kolom dikirim
await pem(`update ajak_hadiah set dikirim = now() where id = $1`, [vc[0].id]);
await pem(`insert into events(slug, style, status, config) values ('adik-rina', 'jawa', 'draft', '{"names":["Adik Rina"]}')`);
const evN = await satu(pem, `select id from events where slug = 'adik-rina'`);
const pN = await satu(pem, `select ajak_pesanan_buat($1,'Adik Rina',null,$2,20000000,0,false,$3)`, [evN, hari(200), vc[0].kode]);
assert.equal(Number(await satu(pem, `select total from pesanan where id = $1`, [pN])), 14000000);
const vPakai = (await pem(`select * from ajak_hadiah where id = $1`, [vc[0].id]))[0];
assert.ok(vPakai.dipakai); assert.equal(vPakai.untuk_event, evN); assert.equal(Number(vPakai.nilai), 6000000);
await gagal(pem(`select voucher_cek($1)`, [vc[0].kode]), /sudah dipakai/);
await db.query(`update ajak_hadiah set dipakai = null, berlaku_sampai = current_date - 1 where id = $1`, [vc[0].id]);
await gagal(pem(`select voucher_cek($1)`, [vc[0].kode]), /masa berlaku/);
await gagal(anon(`select ajak_pesanan_buat($1,'X',null,$2,1,0,false,'')`, [evN, hari(9)]), /permission|Hanya pemilik/);

// batas harian 150
await pem(`insert into calon_klien(nama, wa, dari_website) select 'x' || g, (6280000000000 + g)::text, true from generate_series(1, 148 - 3) g`);
await gagal(kirim('Ramai', '081211112222'), /ramai/);

// pemilik: tahap + jadikan acara (slug unik, draf, nama & tanggal), idempoten
await pem(`update calon_klien set tahap = 'dibalas', dibalas = now() where id = $1`, [r.id]);
const s1 = await satu(pem, `select calon_jadikan($1)`, [r.id]);
assert.match(s1, /^scriptrina-script-ayu-\d{6}$/);
assert.equal(await satu(pem, `select calon_jadikan($1)`, [r.id]), s1);
const ev = (await pem(`select * from events where slug = $1`, [s1]))[0];
assert.equal(ev.status, 'draft'); assert.deepEqual(ev.config.names, ['scriptRina/script Ayu']); assert.equal(ev.config.date, `${hari(90)}T10:00`);
assert.equal(await satu(pem, `select tahap from calon_klien where id = $1`, [r.id]), 'penawaran');
const s2 = await satu(pem, `select calon_jadikan($1)`, [aneh.id]); assert.equal(s2, 'aneh');
await pem(`update calon_klien set nama = 'Aneh' where id = $1`, [r.id]);
await gagal(pem(`update calon_klien set alasan_batal = 'iseng' where id = $1`, [r.id]), /check/);

// BATAL bersih, acara tetap
await db.exec(readFileSync(new URL('BATAL-calon.sql', import.meta.url), 'utf8'));
assert.equal(await satu(pem, `select count(*)::int from pg_tables where tablename in ('calon_klien', 'ajak_kode')`), 0);
assert.equal(await satu(pem, `select count(*)::int from events where slug = $1`, [s1]), 1);
console.log('Calon Klien: semua uji lolos');
