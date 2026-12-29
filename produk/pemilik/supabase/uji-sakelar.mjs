// Uji sakelar website (pengumuman, sembunyikan layanan/bagian, riwayat). PGlite lokal, TIDAK pernah ke database asli.
// Jalankan dari akar repo: node produk/pemilik/supabase/uji-sakelar.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const proj = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\/]$/, '');
const { PGlite } = await import(pathToFileURL(`${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist/index.js`).href);
const db = new PGlite();
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
// Penjaga pemilik asli ada di undangan-digital/schema.sql; di sini cukup tiruannya: pemilik P dengan langkah kedua (aal2).
await db.exec(`create table public.pemilik(user_id uuid primary key);
  create or replace function public.is_pemilik() returns boolean language sql stable security definer set search_path = public as $$
    select exists (select 1 from public.pemilik where user_id = auth.uid()) and coalesce(current_setting('uji.aal', true), '') = 'aal2' $$;`);
const sql = readFileSync(new URL('sakelar.sql', import.meta.url), 'utf8');
await db.exec(sql); await db.exec(sql); // aman diulang

const P = '11111111-1111-1111-1111-111111111111', L = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'l@x')`, [P, L]);
await db.query('insert into public.pemilik values ($1)', [P]);
const sebagai = async (uid, aal, q, p) => {
  await db.exec(`set uji.aal = '${aal}'; ${uid ? `set role authenticated; set request.jwt.claim.sub = '${uid}'` : 'set role anon'}`);
  try { return Object.values((await db.query(q, p)).rows[0] ?? {})[0]; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
};
const pem = (q, p) => sebagai(P, 'aal2', q, p), anon = (q, p) => sebagai(null, '', q, p);
const simpan = (isi, dari) => pem('select public.sakelar_simpan($1::jsonb, $2)', [JSON.stringify(isi), dari]);
const nanti = (hari) => new Date(Date.now() + hari * 864e5).toISOString();
const kabar = (x = {}) => ({ nyala: true, judul: 'Libur 1 Januari', isi: 'Kami balas lagi tanggal 2.', jenis: 'libur', sampai: nanti(3), tempat: ['website'], ...x });

assert.deepEqual(await anon('select public.sakelar_baca()'), { versi: 0, isi: {} }, 'belum pernah diatur = bawaan');

// hak ubah: pengunjung, akun lain, dan pemilik tanpa langkah kedua ditolak di semua fungsi
for (const [nama, uid, aal] of [['pengunjung', null, ''], ['akun lain', L, 'aal2'], ['pemilik tanpa langkah kedua', P, 'aal1']])
  for (const q of [`select public.sakelar_simpan('{}'::jsonb, 0)`, 'select public.sakelar_kembalikan(0, 0)', 'select * from public.sakelar_riwayat()'])
    await assert.rejects(sebagai(uid, aal, q), /permission denied|Hanya pemilik/, `${nama}: ${q}`);
for (const uid of [null, P]) await assert.rejects(sebagai(uid, 'aal2', 'select * from public.sakelar_versi'), /permission denied/, 'tabel tertutup');

// simpan lalu terlihat pengunjung
assert.equal(await simpan({ pengumuman: kabar(), layanan: ['qr-digicam'], bagian: ['paket'] }, 0), 1);
let b = await anon('select public.sakelar_baca()');
assert.equal(b.versi, 1); assert.equal(b.isi.pengumuman.judul, 'Libur 1 Januari'); assert.deepEqual(b.isi.layanan, ['qr-digicam']); assert.deepEqual(b.isi.bagian, ['paket']);

// dua HP bersamaan: yang memakai versi lama ditolak
await assert.rejects(simpan({ layanan: [] }, 0), /HP lain/);
assert.equal((await anon('select public.sakelar_baca()')).versi, 1);

// isian yang ditolak
const tolak = [
  [[], /tidak dikenal/], [{ asing: 1 }, /tidak dikenal/], [{ layanan: ['x'] }, /tidak dikenal/], [{ layanan: 'qr-digicam' }, /tidak dikenal/], [{ layanan: ['qr-digicam', 'qr-digicam'] }, /tidak dikenal/],
  [{ bagian: ['kontak'] }, /tidak dikenal/], [{ bagian: [null] }, /tidak dikenal/],
  [{ layanan: ['undangan-digital', 'telepon-pesan-suara', 'ipadbooth-acara', 'qr-digicam', 'buku-tamu-digital'] }, /satu layanan/],
  [{ pengumuman: kabar({ asing: 1 }) }, /tidak dikenal/], [{ pengumuman: 'x' }, /tidak dikenal/], [{ pengumuman: kabar({ nyala: 'ya' }) }, /tidak dikenal/],
  [{ pengumuman: kabar({ judul: '  ' }) }, /Judul/], [{ pengumuman: kabar({ judul: 'a'.repeat(41) }) }, /Judul/], [{ pengumuman: kabar({ judul: 5 }) }, /Judul/],
  [{ pengumuman: kabar({ judul: '<b>x' }) }, /Tanda/], [{ pengumuman: kabar({ isi: 'a > b' }) }, /Tanda/], [{ pengumuman: kabar({ isi: 'a'.repeat(161) }) }, /Isi/],
  [{ pengumuman: kabar({ jenis: 'promo' }) }, /Jenis/], [{ pengumuman: kabar({ tempat: [] }) }, /tempat/i], [{ pengumuman: kabar({ tempat: ['dasbor'] }) }, /tidak dikenal/],
  [{ pengumuman: kabar({ sampai: nanti(-1) }) }, /berhenti/], [{ pengumuman: kabar({ sampai: nanti(61) }) }, /berhenti/], [{ pengumuman: kabar({ sampai: 'besok' }) }, /berhenti/], [{ pengumuman: kabar({ sampai: '2027-99-99T10:00:00Z' }) }, /berhenti/], [{ pengumuman: kabar({ sampai: undefined }) }, /berhenti/],
];
for (const [isi, pola] of tolak) await assert.rejects(simpan(isi, 1), pola, JSON.stringify(isi));
await assert.rejects(pem('select public.sakelar_simpan(null, 1)'), /tidak dikenal/);
assert.equal((await anon('select public.sakelar_baca()')).versi, 1, 'yang ditolak tidak menambah versi');

// pengumuman mati: boleh setengah terisi, dan tidak pernah terkirim ke pengunjung
assert.equal(await simpan({ pengumuman: { nyala: false, judul: 'Draf rahasia' } }, 1), 2);
assert.deepEqual(await anon('select public.sakelar_baca()'), { versi: 2, isi: {} });

// kembalikan: versi lama jadi versi baru; 0 = bawaan
assert.equal(await pem('select public.sakelar_kembalikan(1, 2)'), 3);
assert.deepEqual((await anon('select public.sakelar_baca()')).isi.layanan, ['qr-digicam']);
await assert.rejects(pem('select public.sakelar_kembalikan(1, 2)'), /HP lain/);
await assert.rejects(pem('select public.sakelar_kembalikan(99, 3)'), /tidak ditemukan/);
assert.equal(await pem('select public.sakelar_kembalikan(0, 3)'), 4);
assert.deepEqual(await anon('select public.sakelar_baca()'), { versi: 4, isi: {} });

// lewat tanggal berhenti = hilang sendiri, bagian lain tetap
await db.query(`insert into public.sakelar_versi(versi, isi, oleh) values (5, $1, $2)`, [JSON.stringify({ pengumuman: kabar({ sampai: nanti(-1) }), bagian: ['cara'] }), P]);
b = await anon('select public.sakelar_baca()');
assert.equal(b.isi.pengumuman, undefined); assert.deepEqual(b.isi.bagian, ['cara']);

const r = await pem('select jsonb_agg(x) from public.sakelar_riwayat() x');
assert.deepEqual(r.map((x) => x.versi), [5, 4, 3, 2, 1]); assert.equal(r[2].dari, 1); assert.equal(r[1].dari, 0); assert.equal(r[3].isi.pengumuman.judul, 'Draf rahasia');

// isi website: daftar kolom database = website/isian.json, isian benar tersimpan utuh, yang salah ditolak
const daftar = JSON.parse(readFileSync(`${proj}/website/isian.json`, 'utf8'));
const contoh = { wa: '6281234567890', ig: 'atelier.dua_kenari', harga: [1250000, 1750000], daftar: ['Undangan digital', 'Buku tamu'] };
const penuh = Object.fromEntries(Object.entries(daftar).map(([k, [, j]]) => [k, contoh[j] ?? 'é'.repeat(j)]));
const GB = '_website/gambar-0a1b2c3d.jpg';
for (const k of ['undangan-digital', 'telepon-pesan-suara', 'ipadbooth-acara', 'qr-digicam', 'buku-tamu-digital', 'keepsake', 'love-story', 'heritage']) penuh[`${k}.gambar`] = GB;
assert.equal(await simpan({ isian: penuh }, 5), 6);
assert.deepEqual((await anon('select public.sakelar_baca()')).isi.isian, penuh);
const batasDb = (await db.query(`select pg_get_functiondef('public.sakelar__isian(jsonb)'::regprocedure) d`)).rows[0].d.match(/batas jsonb := '(\{.*?\})'/s)[1];
assert.deepEqual(JSON.parse(batasDb), Object.fromEntries(Object.entries(daftar).map(([k, [, j]]) => [k, j])), 'daftar kolom sama dengan isian.json');
const salah = [['kontak.wa', '081234567890'], ['kontak.wa', '6281234'], ['kontak.wa', 6281234567890], ['kontak.instagram', '@dua kenari'], ['keepsake.harga', [2000000, 1000000]], ['keepsake.harga', [1, 2]], ['keepsake.harga', ['1250000', '1750000']], ['keepsake.harga', [1250000.5, 1750000]],
  ['keepsake.harga', [1250000]], ['keepsake.harga', 1250000], ['keepsake.harga', [1000000, 999999999]], ['keepsake.isi', []], ['keepsake.isi', Array(9).fill('x')], ['keepsake.isi', ['x'.repeat(91)]], ['keepsake.isi', ['x', '']], ['keepsake.isi', 'x'],
  ['beranda.judul', ''], ['beranda.judul', '   '], ['beranda.judul', null], ['beranda.judul', ['x']], ['beranda.judul', 'x'.repeat(51)], ['beranda.judul', '<b>x'], ['asing.judul', 'x'],
  ['qr-digicam.gambar', 'https://contoh.test/a.jpg'], ['qr-digicam.gambar', '_website/../rina/a.jpg'], ['qr-digicam.gambar', '_website/gambar-0a1b2c3d.svg'], ['langkah1.gambar', GB], ['beranda.gambar', GB]];
for (const [k, v] of salah) await assert.rejects(simpan({ isian: { [k]: v } }, 6), /tidak dikenal|belum benar|kosong|panjang|Tanda|baris/, `${k} ${JSON.stringify(v)}`);
for (const v of [[], 'x', null]) await assert.rejects(simpan({ isian: v }, 6), /tidak dikenal/);
console.log(`OK: isi website ${Object.keys(penuh).length} isian tersimpan, ${salah.length + 3} ditolak, daftar = isian.json`);
console.log(`OK: hak ubah 9, isian ditolak ${tolak.length + 1}, dua HP, riwayat, bawaan, berhenti sendiri`);
