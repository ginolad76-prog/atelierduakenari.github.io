// Uji catin.sql + Pantau/Kunci di PGlite lokal, memakai bundel schema kenari yang sama dengan database asli (tidak menyentuh Supabase).
// Jalankan setelah commit SQL + python supabase/gabung.py: node produk/undangan-digital/supabase/uji-catin.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const proj = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\\/]$/, '');
const pg = `${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist`;
const { PGlite } = await import(pathToFileURL(`${pg}/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${pg}/contrib/pgcrypto.js`).href);
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now());
  alter table storage.objects enable row level security; grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:greatest(cardinality(string_to_array(name, '/')) - 1, 0)] $$;`);
const bundel = readFileSync(`${proj}/supabase/JALANKAN-DI-USAHA.sql`, 'utf8');
await db.exec(bundel); await db.exec(bundel); // aman diulang
await db.exec('set search_path to kenari, extensions');

const P = '11111111-1111-1111-1111-111111111111', M = '22222222-2222-2222-2222-222222222222';
await db.query(`insert into auth.users(id, email) values ($1,'p@x'), ($2,'m@member.tjapduakoi.id')`, [P, M]);
await db.query(`insert into pemilik(user_id) values ($1)`, [P]);
const sebagai = async (role, uid, q, p) => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid || ''}'`); try { return Object.values((await db.query(q, p)).rows[0] ?? {})[0]; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } };
const pem = (q, p) => sebagai('authenticated', P, q, p), anon = (q, p) => sebagai('anon', null, q, p);
const nilai = async (q, p) => Object.values((await db.query(q, p)).rows[0])[0];
const hari = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
let lulus = 0; const ok = (n, f) => Promise.resolve(f()).then(() => { lulus++; console.log('ok', n); });

// Dua acara; acara A: akad dan resepsi beda hari.
const cfg = { names: ['Aisyah', 'Fahri'], date: `${hari(62)}T10:00`, gift: [{ bank: 'BCA', number: '123' }], gallery: ['foto.jpg'], suka_ucapan: true, guestbook: { kunci_suara: 'RAHASIA' }, schedule: [
  { title: 'Akad', start: `${hari(60)}T08:00`, groups: ['akad', 'keluarga'] }, { title: 'Resepsi', start: `${hari(62)}T10:00`, groups: ['teman', 'keluarga'] }] };
const acara = async (slug, n) => { const e = await pem(`insert into events(slug, style, config, status, owner) values ($1,'jawa',$2,'live',$3) returning id`, [slug, JSON.stringify({ ...cfg, ...(n === 60 ? {} : { schedule: [] }) }), P]);
  await pem(`select pesanan_buat($1,'Klien',null,$2,5000000,0)`, [e, hari(n)]); return e; };
const A = await acara('acara-a', 60), B = await acara('acara-b', 0);
const tokenLama = await nilai(`select token from pesanan where event_id = $1`, [A]);
const data = (t, pin) => anon(`select catin_data($1,$2)`, [t, pin]), ubah = (aksi, isi, t = TA, pin = PA) => anon(`select catin_ubah($1,$2,$3,$4)`, [t, pin, aksi, JSON.stringify(isi)]);
const undangan = (kode) => anon(`select get_event('acara-a',$1)`, [kode]), buka = (kode, hp, siapa = null) => anon(`select undangan_buka('acara-a',$1,$2,$3)`, [kode, hp, siapa]);
const kirim = (kode, hp, apa, isi) => anon(`select tamu_kirim('acara-a',$1,$2,$3,$4)`, [kode, hp, apa, JSON.stringify(isi)]);
const ucapan = (kode, hp) => anon(`select coalesce(jsonb_agg(u), '[]') from tamu_ucapan('acara-a',$1,$2) u`, [kode, hp]);
const HP = (n) => `hp-uji-nomor-${String(n).padStart(12, '0')}`;

await ok('sebelum ada PIN: undangan dan halaman catin seperti biasa', async () => {
  assert.equal((await undangan(null)).gift.length, 1); assert.deepEqual(await data(tokenLama, '1234'), { ok: false, alasan: 'belum' }); assert.equal(await anon(`select catin_ada($1)`, [tokenLama]), false);
});
await ok('hanya pemilik yang membuat PIN', async () => {
  await assert.rejects(anon(`select catin_pin_buat($1)`, [A]), /permission denied/);
  await assert.rejects(sebagai('authenticated', M, `select catin_pin_buat($1)`, [A]), /Hanya pemilik/);
});
const a = await pem(`select catin_pin_buat($1)`, [A]), b = await pem(`select catin_pin_buat($1)`, [B]), TA = a.token, PA = a.pin;
await ok('PIN empat angka, disimpan sebagai hash, mode bawaan Pantau', async () => {
  assert.match(PA, /^\d{4}$/); assert.equal(TA, tokenLama); assert.doesNotMatch(await nilai(`select pin_hash from catin_akses where event_id = $1`, [A]), new RegExp(`^${PA}`));
  assert.equal((await data(TA, PA)).mode, 'pantau'); assert.equal(await anon(`select catin_ada($1)`, [TA]), true); for (const t of [null, '', 'x'.repeat(36)]) assert.equal(await anon(`select catin_ada($1)`, [t]) || false, false);
});
await ok('anon dan member Kolam tidak bisa membaca tabel baru atau fungsi dalam', async () => {
  for (const t of ['catin_akses', 'undangan_atur', 'tamu_atur', 'tamu_hp']) for (const r of ['anon', 'authenticated']) await assert.rejects(sebagai(r, M, `select * from ${t}`), /permission denied/, t);
  for (const f of [`catin__isi('${A}')`, `catin__cek('x','y')`, `undangan__kunci('${A}')`, `catin__tutup('${A}')`]) await assert.rejects(anon(`select ${f}`), /permission denied/, f);
});
const salah = PA === '0000' ? '1111' : '0000';
await ok('PIN salah: sisa berkurang, kelima kali terkunci, PIN benar pun ditolak sampai waktunya', async () => {
  for (const sisa of [4, 3, 2, 1]) assert.deepEqual(await data(TA, salah), { ok: false, alasan: 'pin', sisa });
  assert.equal((await ubah('mode', { mode: 'kunci' }, TA, salah)).alasan, 'terkunci');
  assert.equal((await data(TA, PA)).alasan, 'terkunci');
  await db.exec(`update catin_akses set terkunci_sampai = now() - interval '1 second'`);
  for (let i = 0; i < 5; i++) await data(TA, salah);
  const menit = await nilai(`select extract(epoch from terkunci_sampai - now()) / 60 from catin_akses where event_id = $1`, [A]);
  assert.ok(menit > 29 && menit <= 30, `terkunci kedua 30 menit, bukan ${menit}`);
  await db.exec(`update catin_akses set terkunci_sampai = now() - interval '1 second'`);
  assert.equal((await data(TA, PA)).ok, true); assert.equal(await nilai(`select salah + kali_terkunci from catin_akses where event_id = $1`, [A]), 0);
  assert.equal(await nilai(`select mode from undangan_atur where event_id = $1`, [A]), 'pantau', 'PIN salah tidak mengubah apa pun');
  for (const t of ['', null, 'x'.repeat(36), "' or 1=1 --"]) assert.deepEqual(await data(t, PA), { ok: false, alasan: 'link' });
  for (const p of [null, '', '12345', "0' or '1"]) assert.equal((await data(TA, p)).ok, false);
  assert.equal((await data(TA, PA)).ok, true);
});

let d;
const tamu = (nama) => d.tamu.find((t) => t.nama === nama);
await ok('tambah tamu: banyak sekaligus, nama dobel dilewati, isian buruk ditolak', async () => {
  d = await ubah('tambah', { acara: 'akad', orang: 3, tamu: [{ nama: ' Tante   Lia ', hp: '0812 3456 7890' }, { nama: 'Om Budi' }, { nama: 'om budi' }, { nama: `<img src=x onerror=1>'; drop table guests;--` }] });
  assert.equal(d.tamu.length, 3); assert.equal(tamu('Tante Lia').hp, '6281234567890'); assert.equal(tamu('Tante Lia').acara, 'akad'); assert.equal(tamu('Tante Lia').orang, 3);
  d = await ubah('tambah', { acara: 'resepsi', tamu: [{ nama: 'Dimas' }] }); d = await ubah('tambah', { acara: 'keduanya', tamu: [{ nama: 'Ibu Ratna' }] });
  assert.equal(tamu('Dimas').orang, 2);
  for (const isi of [{ acara: 'akad', tamu: [] }, { acara: 'akad', tamu: [{ nama: 'X' }] }, { acara: 'pesta', tamu: [{ nama: 'Abc' }] }, { acara: 'akad', orang: 21, tamu: [{ nama: 'Abc' }] },
    { acara: 'akad', tamu: [{ nama: 'Abc', hp: '12' }] }, { acara: 'akad', tamu: Array(301).fill({ nama: 'Abc' }) }, 'bukan objek']) await assert.rejects(ubah('tambah', isi));
});
await ok('tiga pilihan acara: tiap tamu hanya melihat acaranya, tanggal utama ikut', async () => {
  const lihat = async (n) => { const e = await undangan(tamu(n).kode); return [e.schedule.map((s) => s.title).join('+'), e.date.slice(0, 10)]; };
  assert.deepEqual(await lihat('Tante Lia'), ['Akad', hari(60)]); assert.deepEqual(await lihat('Dimas'), ['Resepsi', hari(62)]); assert.equal((await lihat('Ibu Ratna'))[0], 'Akad+Resepsi');
  assert.deepEqual(Object.fromEntries(Object.entries(d.jadwal).map(([k, v]) => [k, v.map((s) => s.title).join('+')])), { akad: 'Akad', resepsi: 'Resepsi', keduanya: 'Akad+Resepsi' });
  assert.equal((await undangan(tamu('Tante Lia').kode)).guest_max, 3);
});
await ok('halaman catin tidak membawa uang, rekening, atau data acara lain', async () => {
  const s = JSON.stringify(d); for (const k of ['total', 'rekening', 'BCA', 'pin_hash', 'RAHASIA', 'acara-b', TA]) assert.ok(!s.includes(k), k);
});
await ok('ubah, terkirim, ingatkan, dan riwayat "pengantin"', async () => {
  const id = tamu('Om Budi').id;
  d = await ubah('ubah', { id, nama: 'Om Budi & Keluarga', hp: '', acara: 'keduanya', orang: 5, batas: 3 }); const t = tamu('Om Budi & Keluarga');
  assert.deepEqual([t.acara, t.orang, t.batas, t.hp], ['keduanya', 5, 3, null]);
  await assert.rejects(ubah('ubah', { id, nama: 'DIMAS' }), /sudah ada/); await assert.rejects(ubah('ubah', { id, nama: 'Om Budi', batas: 11 }));
  d = await ubah('terkirim', { id }); d = await ubah('ingatkan', { id }); assert.ok(tamu('Om Budi & Keluarga').terkirim && tamu('Om Budi & Keluarga').diingatkan);
  d = await ubah('terkirim', { id, batal: true }); assert.equal(tamu('Om Budi & Keluarga').terkirim, null);
  assert.equal(await nilai(`select oleh_jenis from riwayat where bagian = 'tamu' and baris = $1 order by id desc limit 1`, [id]), 'pengantin');
});
await ok('pengantin A tidak bisa menyentuh tamu, izin, atau acara B', async () => {
  const id = await nilai(`insert into guests(event_id, code, name) values ($1,'tamub1','Tamu B') returning id`, [B]), h = await nilai(`insert into tamu_hp(guest_id, hp_hash, status) values ($1,'x','menunggu') returning id`, [id]);
  for (const aksi of ['ubah', 'hapus', 'terkirim', 'ingatkan', 'ganti_hp', 'ganti_link']) await assert.rejects(ubah(aksi, { id, nama: 'Dibajak' }), /tidak ditemukan/);
  await assert.rejects(ubah('izinkan', { id: h }), /sudah dijawab/); await assert.rejects(ubah('hapus', { id: 'bukan-uuid' }), /tidak ditemukan/);
  assert.equal(await nilai(`select name from guests where id = $1`, [id]), 'Tamu B'); assert.equal((await data(TA, b.pin === PA ? salah : b.pin)).ok, false); await data(TA, PA);
});
await ok('kunci terlarang diabaikan: tanggal, rekening, dan tema tidak ikut berubah', async () => {
  const dulu = await nilai(`select md5(config::text || style || status) from events where id = $1`, [A]);
  await ubah('mode', { mode: 'pantau', config: { gift: 'penipu' }, date: '2000-01-01', style: 'x', event_id: B }); await assert.rejects(ubah('rekening', { gift: 'penipu' }), /tidak dikenali/);
  assert.equal(await nilai(`select md5(config::text || style || status) from events where id = $1`, [A]), dulu);
});

const lia = tamu('Tante Lia').kode, liaId = tamu('Tante Lia').id;
await ok('Pantau: HP dihitung sekali saat Buka ditekan, tidak ada yang ditolak, dan tidak bisa dibanjiri', async () => {
  await undangan(lia); d = await data(TA, PA); assert.equal(tamu('Tante Lia').dibuka, 0, 'melihat sampul tidak dihitung');
  for (const n of [1, 1, 2, 3, 4]) assert.equal((await buka(lia, HP(n))).status, 'masuk');
  d = await data(TA, PA); assert.equal(tamu('Tante Lia').dibuka, 4);
  for (let n = 100; n < 180; n++) await buka(lia, HP(n)); d = await data(TA, PA); assert.equal(tamu('Tante Lia').dibuka, 60);
  assert.equal((await buka('zzzz', HP(1))).status, 'salah'); await assert.rejects(buka(lia, 'pendek'), /tidak dikenali/);
  await anon(`select submit_rsvp('acara-a',$1,'x','yes',2)`, [lia]);  // jalur lama tetap jalan di Pantau
});
await ok('Tamu ganti HP dan Ganti link', async () => {
  d = await ubah('ganti_hp', { id: liaId }); assert.equal(tamu('Tante Lia').dibuka, 0);
  d = await ubah('ganti_link', { id: liaId }); const t = tamu('Tante Lia'); assert.notEqual(t.kode, lia); assert.equal(t.link_baru, true); assert.equal(t.hadir, true, 'RSVP tetap ada');
  assert.equal((await undangan(lia)).guest_name, null); assert.equal((await buka(lia, HP(1))).status, 'salah');
  d = await ubah('terkirim', { id: liaId }); assert.equal(tamu('Tante Lia').link_baru, false);
});
const dimas = tamu('Dimas').kode, rahasia = ['schedule', 'gift', 'gallery'];
await ok('Kunci: sampul saja sebelum HP terdaftar; HP ketiga minta izin; dua link = dua hitungan', async () => {
  d = await ubah('mode', { mode: 'kunci' });
  for (const kode of [null, 'zzzz', dimas]) { const e = await undangan(kode); assert.equal(e.pintu_terkunci, true); for (const k of rahasia) assert.equal(e[k], undefined, k); }
  assert.equal((await undangan(dimas)).hp_kunci, true); assert.equal((await undangan(dimas)).guest_name, 'Dimas'); assert.equal((await undangan(null)).hp_kunci, undefined);
  const satu = await buka(dimas, HP(1)); assert.equal(satu.isi.gift.length, 1); assert.equal(satu.isi.schedule[0].title, 'Resepsi'); assert.ok(!JSON.stringify(satu).includes('RAHASIA'));
  await buka(dimas, HP(2)); assert.deepEqual(await buka(dimas, HP(3)), { status: 'penuh', dibuka: 2 });
  assert.equal((await buka(dimas, HP(1))).status, 'masuk', 'HP terdaftar tetap masuk');
  assert.deepEqual(await buka(dimas, HP(3), ' Sari '), { status: 'menunggu' }); assert.deepEqual(await buka(dimas, HP(3)), { status: 'menunggu' });
});
await ok('Kunci: izin hanya untuk HP yang meminta, tolak tetap ditolak', async () => {
  await buka(dimas, HP(4), 'Orang Lain'); d = await data(TA, PA); assert.deepEqual(d.izin.map((x) => x.siapa), ['Sari', 'Orang Lain']);
  d = await ubah('izinkan', { id: d.izin[0].id }); d = await ubah('tolak', { id: d.izin[0].id }); assert.equal(d.izin.length, 0);
  assert.ok((await buka(dimas, HP(3))).isi); assert.deepEqual(await buka(dimas, HP(4), 'Coba Lagi'), { status: 'ditolak' }); assert.equal((await buka(dimas, HP(5))).status, 'penuh');
  for (let n = 20; n < 29; n++) await buka(dimas, HP(n), 'Banjir'); await assert.rejects(buka(dimas, HP(29), 'Banjir'), /Terlalu banyak/);
});
await ok('Kunci: RSVP, ucapan, dan hadiah hanya dari HP yang masuk', async () => {
  const r = { attend: 'yes', count: '2' }, u = { text: 'Selamat ya!' }, g = { name: 'Dimas', via: 'transfer' };
  await kirim(dimas, HP(1), 'rsvp', r); await kirim(dimas, HP(1), 'ucapan', u); await kirim(dimas, HP(1), 'hadiah', g);
  assert.equal((await ucapan(dimas, HP(1))).length, 1, 'HP terdaftar membaca ucapan'); assert.equal((await ucapan(dimas, HP(1)))[0].attend, 'yes');
  for (const [k, hp] of [[dimas, HP(4)], [dimas, HP(5)], [dimas, null], [null, HP(1)], ['zzzz', HP(1)]]) assert.equal((await ucapan(k, hp)).length, 0, 'HP lain tidak membaca ucapan');
  for (const k of [dimas, null]) assert.equal(await anon(`select count(*)::int from get_wishes('acara-a',$1)`, [k]), 0, 'jalur lama juga tertutup');
  for (const [apa, isi] of [['rsvp', r], ['ucapan', u], ['hadiah', g]]) for (const hp of [HP(4), HP(5), '', null]) await assert.rejects(kirim(dimas, hp, apa, isi), /belum diizinkan/, apa);
  for (const kode of [dimas, null]) { await assert.rejects(anon(`select submit_rsvp('acara-a',$1,'Tamu Gelap','no',0)`, [kode]), /belum diizinkan/); await assert.rejects(anon(`select submit_wish('acara-a',$1,'Tamu Gelap','halo semua',false,'')`, [kode]), /belum diizinkan/); }
  await assert.rejects(kirim(dimas, HP(1), 'hapus', {}), /tidak dikenali/);
  d = await ubah('ganti_hp', { id: tamu('Dimas').id }); assert.equal(tamu('Dimas').datang, 2);
  await assert.rejects(kirim(dimas, HP(1), 'rsvp', r), /belum diizinkan/); assert.equal((await buka(dimas, HP(1))).status, 'penuh', 'HP lama tidak masuk lagi sendiri'); assert.equal((await buka(dimas, HP(40))).status, 'masuk');
});
await ok('kembali ke Pantau: undangan terbuka lagi', async () => { await ubah('mode', { mode: 'pantau' }); assert.equal((await undangan(dimas)).gift.length, 1); assert.equal((await undangan(null)).gift.length, 1); assert.equal(await anon(`select count(*)::int from get_wishes('acara-a')`), 1); await assert.rejects(ubah('mode', { mode: 'x' })); });
await ok('pesan WA tersimpan dan wajib berisi {link}', async () => {
  d = await ubah('pesan', { pesan: 'Halo {nama} {link}' }); assert.equal(d.pesan, 'Halo {nama} {link}'); assert.equal(d.pengingat, null); await assert.rejects(ubah('pesan', { pesan: 'tanpa' }), /berisi/);
});
await ok('hapus tamu, lalu pemilik bisa mengembalikannya lewat riwayat', async () => {
  d = await ubah('hapus', { id: liaId }); assert.equal(tamu('Tante Lia'), undefined);
  await pem(`select riwayat_kembalikan($1)`, [await nilai(`select max(id) from riwayat where baris = $1`, [liaId])]); d = await data(TA, PA); assert.equal(tamu('Tante Lia').id, liaId);
});
await ok('hari terakhir acara: daftar ditutup, izin dan kirim tetap bisa', async () => {
  assert.equal((await data(b.token, b.pin)).tutup, true); assert.equal(d.tutup, false);
  await assert.rejects(ubah('tambah', { acara: 'akad', tamu: [{ nama: 'Telat' }] }, b.token, b.pin), /sudah ditutup/);
  const t = (await data(b.token, b.pin)).tamu[0]; assert.ok((await ubah('terkirim', { id: t.id }, b.token, b.pin)).tamu[0].terkirim);
});
await ok('link bocor: link lama mati, PIN lama tidak berlaku; pesanan batal ditolak', async () => {
  const c = await pem(`select catin_pin_buat($1, true)`, [A]); assert.notEqual(c.token, TA); assert.equal((await data(TA, PA)).alasan, 'link'); assert.equal((await data(c.token, c.pin)).ok, true);
  if (c.pin !== PA) assert.equal((await data(c.token, PA)).ok, false);
  await db.exec(`update pesanan set status = 'batal' where event_id = '${A}'`); assert.equal((await data(c.token, c.pin)).alasan, 'link');
});
await ok('BATAL-catin.sql: undangan kembali seperti semula, tamu dan RSVP tetap ada', async () => {
  await db.exec(`update undangan_atur set mode = 'kunci'`); const n = await nilai('select count(*)::int from guests'), r = await nilai('select count(*)::int from rsvps');
  await db.exec(readFileSync(new URL('BATAL-catin.sql', import.meta.url), 'utf8'));
  assert.equal((await undangan(dimas)).gift.length, 1); assert.equal(await anon(`select count(*)::int from get_wishes('acara-a')`), 1); await anon(`select submit_rsvp('acara-a',$1,'x','no',0)`, [dimas]);
  assert.deepEqual([await nilai('select count(*)::int from guests'), await nilai('select count(*)::int from rsvps')], [n, r]);
  await db.exec(bundel); // bisa dipasang lagi
});
await ok('kode bersama: kode lemah tidak berlaku, kode dasbor berlaku, batas salah tidak mengunci tamu asli', async () => {
  const pasang = (kode) => db.query(`update events set config = config || jsonb_build_object('pintu', jsonb_build_object('aktif', true, 'kode', $2::text)) where id = $1`, [B, kode]);
  const masuk = (kode, nama = 'Tante Lia') => anon(`select pintu_masuk('acara-b',$1,$2)`, [kode, nama]), bersama = async () => (await anon(`select get_event('acara-b',null)`)).pintu_bersama;
  for (const k of ['', 'MELATI25', '1234567890', 'MELATIINDAH', 'A1-------------']) { await pasang(k); assert.equal(await bersama(), false, k); await assert.rejects(masuk(k), /tidak memakai kode bersama/, k); }
  await pasang('K7MQ2-R3XWT'); assert.equal(await bersama(), true);
  for (const k of ['k7mq2r3xwt', ' K7MQ2 R3XWT ']) assert.match(await masuk(k), /^[0-9a-f]{12}$/);
  for (const k of [null, '', 'MELATI25', 'K7MQ2-R3XWA']) assert.equal(await masuk(k), null);
  await db.query(`insert into pintu_coba(event_id) select $1 from generate_series(1, 100)`, [B]);
  await assert.rejects(masuk('K7MQ2-R3XWA'), /Terlalu banyak percobaan/); assert.match(await masuk('K7MQ2-R3XWT', 'Om Budi'), /^[0-9a-f]{12}$/);
  await assert.rejects(anon(`select pintu_kode('x')`), /permission denied/);
});
console.log(`SEMUA OK (${lulus})`);
