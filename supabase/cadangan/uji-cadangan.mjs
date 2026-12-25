// Uji cadangan malam dari ujung ke ujung: database tiruan (PGlite) -> server REST tiruan -> berkas terkunci -> database kosong -> isinya sama.
// Tidak pernah menyentuh database asli. node --test supabase/cadangan/uji-cadangan.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const proj = fileURLToPath(new URL('../..', import.meta.url)), tes = join(proj, 'produk/buku-tamu-digital/supabase/tes');
const pg = join(tes, 'node_modules/@electric-sql/pglite/dist');
const { PGlite } = await import(pathToFileURL(join(pg, 'index.js')).href);
const { pgcrypto } = await import(pathToFileURL(join(pg, 'contrib/pgcrypto.js')).href);
const baca = (p) => readFileSync(join(proj, p), 'utf8');
const SANDI = 'kalimat-sandi-uji-yang-panjang-2026', RAHASIA = 'Tante "Sri" O\'Neil 🌸 \\ $$', PEMILIK = '11111111-1111-4111-8111-111111111111';

async function dbKenari() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(baca('produk/buku-tamu-digital/supabase/tes/shim.sql'));
  await db.exec(`create schema storage; create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid); alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
    create or replace function auth.role() returns text language sql stable as $$ select current_user::text $$;`);
  await db.exec(baca('supabase/JALANKAN-DI-USAHA.sql'));
  return db;
}
const daftarTabel = async (db) => (await db.query(`select c.oid::int, c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'kenari' and c.relkind = 'r' order by 2`)).rows;
const isi = async (db) => { const o = {}; for (const { t } of await daftarTabel(db)) o[t] = (await db.query(`select coalesce(json_agg(j order by j::text), '[]') a from (select to_jsonb(x) j from kenari."${t}" x) y`)).rows[0].a; return o; };

// PostgREST secukupnya: daftar tabel (OpenAPI), halaman per Range, dan jumlah total di Content-Range.
const ulah = {}; let asal, server, alamat;
const jawab = async (q, r) => {
  const u = new URL(q.url, 'http://x'), t = u.pathname.replace('/rest/v1/', '');
  if (q.headers.apikey !== 'sb_secret_uji' || q.headers['accept-profile'] !== 'kenari') { r.writeHead(401); return r.end(JSON.stringify({ message: `ditolak ${RAHASIA}` })); }
  if (!t) {
    const definitions = {};
    for (const { oid, t: nama } of await daftarTabel(asal)) {
      if (nama === ulah.tabelHilang) continue;
      const pk = (await asal.query(`select a.attname n from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any(k.conkey) where k.conrelid = $1 and k.contype = 'p'`, [oid])).rows.map((x) => x.n);
      const kolom = (await asal.query(`select attname n from pg_attribute where attrelid = $1 and attnum > 0 and not attisdropped order by attnum`, [oid])).rows;
      definitions[nama] = { properties: Object.fromEntries(kolom.map(({ n }) => [n, { description: pk.includes(n) ? 'Note:\nThis is a Primary Key.<pk/>' : '' }])) };
    }
    return r.end(JSON.stringify({ definitions, paths: Object.fromEntries(Object.keys(definitions).map((k) => [`/${k}`, {}])) }));
  }
  if (t === ulah.galat) { r.writeHead(500); return r.end(JSON.stringify({ message: RAHASIA })); }
  const [dari, sampai] = q.headers.range.split('-').map(Number), urut = u.searchParams.get('order').split(',').map((k) => `"${k}"`).join(',');
  const total = (await asal.query(`select count(*)::int n from kenari."${t}"`)).rows[0].n;
  const baris = (await asal.query(`select to_jsonb(x) j from (select * from kenari."${t}" order by ${urut} limit ${Math.min(sampai - dari + 1, 1000)} offset ${dari}) x`)).rows.map((x) => x.j);
  if (t === ulah.kurang) baris.pop();
  r.writeHead(baris.length < total ? 206 : 200, { 'content-range': `${baris.length ? `${dari}-${dari + baris.length - 1}` : '*'}/${total}` }); r.end(JSON.stringify(baris));
};
const jalan = (arg, env = {}) => new Promise((ok) => {
  const p = spawn(process.execPath, [join(proj, 'supabase/cadangan/cadangan.mjs'), ...arg], { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, KENARI_URL: alamat, KENARI_SECRET: 'sb_secret_uji', BACKUP_SANDI: SANDI, ...env } });
  let teks = ''; p.stdout.on('data', (d) => { teks += d; }); p.stderr.on('data', (d) => { teks += d; }); p.on('close', (kode) => ok({ kode, teks }));
});
const sementara = [], folder = () => { sementara.push(mkdtempSync(join(tmpdir(), 'cad-'))); return sementara.at(-1); };
const gagalBersih = async (env, pola) => { const d = folder(), h = await jalan(['ambil', d], env); assert.equal(h.kode, 1, h.teks); assert.match(h.teks, pola); assert.deepEqual(readdirSync(d), []); assert.ok(!h.teks.includes('Sri')); };

let berkas, cadangan;
before(async () => {
  asal = await dbKenari();
  await asal.query(`insert into auth.users(id, email) values ($1, 'pemilik@contoh.test')`, [PEMILIK]);
  await asal.query(`insert into kenari.pemilik(user_id) values ($1) on conflict do nothing`, [PEMILIK]);
  await asal.query(`insert into kenari.events(slug, style, config, status, owner) values ('nikah-uji', 'jawa', $1, 'live', $2)`, [JSON.stringify({ names: ['Ayu', RAHASIA], angka: 0.1, kosong: null }), PEMILIK]);
  await asal.query(`insert into kenari.guests(event_id, code, name) select id, 'tamu' || lpad(i::text, 5, '0'), 'Tamu ' || i from kenari.events, generate_series(1, 1500) i where slug = 'nikah-uji'`);
  await asal.query(`update kenari.guests set name = $1, sent_at = now() where code = 'tamu00007'`, [RAHASIA]);
  await asal.query(`insert into kenari.pesanan(event_id, klien_nama, tanggal_acara, total) select id, 'Ayu', '2027-02-14', 5000000 from kenari.events where slug = 'nikah-uji'`);
  for (const j of ['DP', 'Pelunasan']) await asal.query(`select kenari.uang__tagih((select id from kenari.pesanan), 'dp', $1, 2500000, '2027-02-01')`, [j]);
  await asal.query(`insert into kenari.pembayaran(tagihan_id, jumlah, cara, bukti, status, nomor_kuitansi) select id, 2500000, 'transfer', '\\xffd8ff00'::bytea, 'cocok', kenari.uang__nomor('KW', 'kenari.uang_no_kuitansi') from kenari.tagihan where judul = 'DP'`);
  await asal.query(`insert into kenari.riwayat(event_id, oleh_jenis, bagian, sesudah) select id, 'pemilik', 'status', '"live"' from kenari.events where slug = 'nikah-uji'`);
  await asal.query(`insert into kenari.pintu_coba(event_id) select id from kenari.events where slug = 'nikah-uji'`);
  server = createServer((q, r) => jawab(q, r).catch((e) => { r.writeHead(500); r.end(String(e)); })); await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); alamat = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server?.close(); for (const d of sementara) rmSync(d, { recursive: true, force: true }); });

test('kunci belum diisi = GAGAL, tanpa berkas', async () => { await gagalBersih({ BACKUP_SANDI: '' }, /BACKUP_SANDI belum diisi/); await gagalBersih({ KENARI_SECRET: '' }, /KENARI_SECRET belum diisi/); });
test('sandi terlalu pendek = GAGAL (berkasnya bisa diunduh siapa saja dari repo publik)', () => gagalBersih({ BACKUP_SANDI: 'pendek123' }, /minimal 20/));
test('kunci salah = GAGAL tanpa membocorkan jawaban server', () => gagalBersih({ KENARI_SECRET: 'salah' }, /401/));
test('satu tabel galat = GAGAL tanpa membocorkan isinya', async () => { ulah.galat = 'guests'; await gagalBersih({}, /guests.*500/); delete ulah.galat; });
test('baris kurang dari jumlah di database = GAGAL', async () => { ulah.kurang = 'pesanan'; await gagalBersih({}, /pesanan.*tidak lengkap/); delete ulah.kurang; });
test('tabel yang seharusnya ada tidak terbaca = GAGAL', async () => { ulah.tabelHilang = 'tagihan'; await gagalBersih({}, /tagihan/); delete ulah.tabelHilang; });
test('database kosong = GAGAL', async () => {
  const penuh = asal; asal = await dbKenari(); await asal.exec('truncate kenari.events cascade');
  try { await gagalBersih({}, /kosong/); } finally { asal = penuh; }
});
test('cadangan berhasil: satu berkas terkunci, tanpa isi mentah di berkas maupun log', async () => {
  const d = folder(), h = await jalan(['ambil', d]); assert.equal(h.kode, 0, h.teks);
  const f = readdirSync(d); assert.equal(f.length, 1); assert.match(f[0], /^kenari-\d{4}-\d\d-\d\d\.json\.gz\.enc$/);
  berkas = join(d, f[0]); const b = readFileSync(berkas);
  assert.equal(b.subarray(0, 8).toString(), 'Salted__'); for (const x of ['Tamu 1', 'nikah-uji', 'guests']) assert.ok(!b.includes(x));
  for (const x of ['Sri', 'nikah-uji', SANDI, 'sb_secret_uji']) assert.ok(!h.teks.includes(x), `log memuat ${x}`);
});
test('sandi salah = pesan jelas', async () => { const d = folder(), h = await jalan(['pulihkan', berkas, join(d, 'x.sql')], { BACKUP_SANDI: 'sandi-lain-yang-juga-panjang' }); assert.equal(h.kode, 1); assert.match(h.teks, /Sandi salah atau berkas rusak/); assert.deepEqual(readdirSync(d), []); });
test('dipulihkan ke database baru: semua tabel sama persis, nomor invoice dan riwayat berlanjut', async () => {
  const d = folder(), sql = join(d, 'pulih.sql'), h = await jalan(['pulihkan', berkas, sql]); assert.equal(h.kode, 0, h.teks);
  const baru = await dbKenari(); await baru.query(`insert into auth.users(id, email) values ($1, 'pemilik@contoh.test')`, [PEMILIK]);
  cadangan = readFileSync(sql, 'utf8'); await baru.exec(cadangan);
  const a = await isi(asal), b = await isi(baru); assert.equal(a.guests.filter((g) => g.code.startsWith('tamu0')).length, 1500); assert.deepEqual(b, a);
  const th = (await baru.query(`select to_char(now() at time zone 'Asia/Makassar', 'YYYY') t`)).rows[0].t;
  await baru.query(`select kenari.uang__tagih((select id from kenari.pesanan), 'lain', 'Tambahan', 1000, '2027-02-01')`);
  assert.equal((await baru.query(`select nomor from kenari.tagihan where judul = 'Tambahan'`)).rows[0].nomor, `INV-${th}-0003`);
  await baru.query(`insert into kenari.riwayat(event_id, oleh_jenis, bagian) select id, 'sistem', 'status' from kenari.events where slug = 'nikah-uji'`);
  assert.equal((await baru.query(`show session_replication_role`)).rows[0].session_replication_role, 'origin'); // pagar database menyala lagi
});
test('database yang masih berisi acara klien menolak dipulihkan, isinya tidak berubah', async () => {
  const sebelum = await isi(asal); await assert.rejects(asal.exec(cadangan), /masih berisi acara/); await asal.exec('rollback').catch(() => {}); assert.deepEqual(await isi(asal), sebelum);
});
test('project baru: akun pemilik lama diganti akun pemilik baru', async () => {
  const PB = '22222222-2222-4222-8222-222222222222', d = folder(), sql = join(d, 'p.sql'), h = await jalan(['pulihkan', berkas, sql, `${PEMILIK}=${PB}`]); assert.equal(h.kode, 0, h.teks);
  const s = readFileSync(sql, 'utf8'); assert.ok(!s.includes(PEMILIK) && s.includes(PB));
});
test('workflow: hanya jadwal/manual, merah bila tidak ada berkas, tidak menyimpan selain folder terkunci', () => {
  const w = baca('.github/workflows/cadangan.yml'); assert.match(w, /schedule:/); assert.match(w, /workflow_dispatch:/); assert.doesNotMatch(w, /pull_request|push:/);
  assert.match(w, /if-no-files-found: error/); assert.match(w, /contents: read/); assert.doesNotMatch(w, /exit 0|\|\| true|continue-on-error/);
});
