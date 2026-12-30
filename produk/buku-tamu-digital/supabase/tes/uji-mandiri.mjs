// Pemilik mandiri: ubah, hapus, kembalikan, tempel, dan sakelar Buku Tamu. PGlite, tidak ke database asli.
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync } from 'node:fs'
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
const f = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const O = '00000000-0000-0000-0000-0000000000a1', X = '00000000-0000-0000-0000-0000000000b2', S = '00000000-0000-0000-0000-0000000000c3'
const U = (n) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
let db, E1, E2, G, dev
async function as(uid, sql, params = [], aal = 'aal2') {
  return db.transaction(async (tx) => {
    if (uid === null) await tx.exec('set local role anon')
    else await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true), set_config('request.jwt.claim.aal', '${aal}', true)`)
    return (await tx.query(sql, params)).rows
  })
}
const one = async (...a) => Object.values((await as(...a))[0])[0]
const q = async (s, p) => (await db.query(s, p)).rows
const err = async (p) => { try { await p } catch (e) { return String(e.message) } return 'NO_ERROR' }
const daftar = () => one(O, 'select gb_catatan_daftar($1)', [E1])
const catat = (id, nama, kode = null, pax = 2) => one(null, 'select gb_meja_catat($1,$2,$3,$4,$5,null,$6)', ['acara', dev, id, kode, nama, pax])
const kado = (id, tamu, jenis = 'amplop', nominal = 100000) => one(null, 'select gb_meja_hadiah($1,$2,$3,$4,$5,$6,null,$7)', ['acara', dev, id, tamu, jenis, 'events/acara/buku-tamu-digital/2026-12-29/a1.jpg', nominal])
const atur = (isi) => one(O, 'select gb_atur($1,$2)', [E1, isi])

before(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  for (const p of ['./shim.sql', '../../../undangan-digital/supabase/schema.sql', '../../../undangan-digital/supabase/pintu.sql', '../../../bersama/supabase/perangkat.sql', '../guestbook.sql', '../guestbook.sql']) await db.exec(f(p))
  await db.query(`insert into auth.users(id, email) values ($1,'o@x.test'),($2,'x@x.test'),($3,'s@x.test')`, [O, X, S])
  await db.query('insert into pemilik(user_id) values ($1),($2) on conflict do nothing', [O, X])
  const c = '{"date":"2026-12-28T10:00:00+08:00","guestbook":{"catat_nominal":true,"mode_tamu":"private"},"paket":{"buku-tamu-digital":{"pilihan":"meja-tamu","tambahan":["kapsul","checkin"]}}}'
  await as(O, `insert into events(slug, style, status, config) values ('acara','jawa','live',$1)`, [c]); await as(X, `insert into events(slug, style, status, config) values ('lain','jawa','live',$1)`, [c])
  E1 = (await q(`select id from events where slug='acara'`))[0].id; E2 = (await q(`select id from events where slug='lain'`))[0].id
  G = (await as(O, `insert into guests(event_id, code, name) values ($1,'k7x2','Tante Rina') returning id`, [E1]))[0].id
  await q(`update events set config = jsonb_set(config,'{guestbook,mode_tamu}','"santai"')`)
  dev = await one(O, `select device_new('acara','Tablet','buku-tamu-digital')`)
  await catat(U(1), null, 'k7x2'); await kado(U(101), U(1)); await catat(U(2), 'Pak Budi'); await kado(U(102), U(2), 'kado', null)
})

test('hanya pemilik acara dengan login dua langkah; tabel riwayat tidak terbaca', async () => {
  for (const [s, p] of [['select gb_catatan_ubah($1,$2,null,$3)', ['hadir', U(2), '{"pax":3}']], ['select gb_catatan_hapus($1,$2)', ['hadir', U(2)]], ['select gb_catatan_daftar($1)', [E1]], ['select gb_tempel($1,$2)', [E1, '[{"id":"' + U(9) + '","nama":"A"}]']], ['select gb_atur($1,$2)', [E1, '{"mati":{"tv":true}}']]]) {
    assert.match(await err(as(null, s, p)), /permission denied/, 'anon ' + s)
    for (const [u, aal] of [[X, 'aal2'], [S, 'aal2']]) assert.match(await err(as(u, s, p, aal)), /Catatan tidak ditemukan/, s)
  }
  await db.query(`insert into auth.mfa_factors(user_id) values ($1)`, [O])
  assert.match(await err(as(O, 'select gb_catatan_hapus($1,$2)', ['hadir', U(2)], 'aal1')), /tidak ditemukan/, 'tanpa langkah kedua')
  for (const u of [null, O]) assert.match(await err(as(u, 'select * from gb_catatan_riwayat')), /permission denied/)
  assert.equal((await q('select count(*)::int n from guestbook_checkins'))[0].n, 2)
})

test('ubah: kolom yang diizinkan saja, dua HP tidak saling menimpa, bisa dikembalikan', async () => {
  await as(O, 'select gb_catatan_ubah($1,$2,$3,$4)', ['hadir', U(2), '{"pax":2,"nama":"Pak Budi"}', '{"pax":4,"nama":" Pak Budi Santoso "}'])
  assert.deepEqual((await q('select nama, pax from guestbook_checkins where id=$1', [U(2)]))[0], { nama: 'Pak Budi Santoso', pax: 4 })
  assert.match(await err(as(O, 'select gb_catatan_ubah($1,$2,$3,$4)', ['hadir', U(2), '{"pax":2}', '{"pax":9}'])), /HP lain/)
  for (const [j, id, isi, re] of [['hadir', U(2), '{"event_id":"x"}', /Kolom/], ['hadir', U(1), '{"nama":"X"}', /Daftar tamu/], ['hadir', U(2), '{"pax":99}', /1 sampai 50/], ['hadiah', U(101), '{"r2_key":"x"}', /Kolom/],
    ['hadiah', U(101), '{"nominal":-5}', /Nominal/], ['hadiah', U(101), '{"checkin_id":"' + U(77) + '"}', /Tamu tidak/], ['ngawur', U(1), '{"a":1}', /tidak ditemukan/]])
    assert.match(await err(as(O, 'select gb_catatan_ubah($1,$2,null,$3)', [j, id, isi])), re, isi)
  // hadiah tertukar nama: dipindah ke tamu lain
  await as(O, 'select gb_catatan_ubah($1,$2,null,$3)', ['hadiah', U(101), JSON.stringify({ checkin_id: U(2), nominal: 250000 })])
  assert.deepEqual((await q('select checkin_id, nominal::int from guestbook_gifts where id=$1', [U(101)]))[0], { checkin_id: U(2), nominal: 250000 })
  const r = await daftar(); await as(O, 'select gb_catatan_kembalikan($1)', [r[0].id])
  assert.deepEqual((await q('select checkin_id, nominal::int from guestbook_gifts where id=$1', [U(101)]))[0], { checkin_id: U(1), nominal: 100000 })
  assert.match(await err(as(O, 'select gb_catatan_kembalikan($1)', [r[0].id])), /Sudah dikembalikan/)
  assert.match(await err(as(X, 'select gb_catatan_kembalikan($1)', [r[1].id])), /tidak ditemukan/)
})

test('hapus: hilang dari rekap dan hitungan, tamu bisa dicatat lagi, kembali bersama hadiahnya', async () => {
  const key = await one(O, `select guestbook_new_key('acara')`), rekap = async () => (await one(null, 'select gb_meja_rekap($1,$2)', ['acara', key])).tamu
  const id = await one(O, 'select gb_catatan_hapus($1,$2)', ['hadir', U(1)])
  assert.deepEqual((await rekap()).map((t) => t.nama), ['Pak Budi Santoso'])
  assert.equal((await one(null, 'select gb_tv_feed($1)', ['acara'])).hadir, 1)
  await catat(U(3), null, 'k7x2')
  assert.match(await err(as(O, 'select gb_catatan_kembalikan($1)', [id])), /tercatat lagi/)
  await as(O, 'select gb_catatan_hapus($1,$2)', ['hadir', U(3)]); await as(O, 'select gb_catatan_kembalikan($1)', [id])
  const t = (await rekap()).find((x) => x.nama === 'Tante Rina'); assert.equal(t.hadiah.length, 1); assert.equal(t.hadiah[0].nominal, 100000)
  // hadiah dihapus sendiri, lalu tamunya: urutan pengembalian dijaga
  const h = await one(O, 'select gb_catatan_hapus($1,$2)', ['hadiah', U(102)]), b = await one(O, 'select gb_catatan_hapus($1,$2)', ['hadir', U(2)])
  assert.match(await err(as(O, 'select gb_catatan_kembalikan($1)', [h])), /Kembalikan tamunya dulu/)
  await as(O, 'select gb_catatan_kembalikan($1)', [b]); await as(O, 'select gb_catatan_kembalikan($1)', [h])
  assert.equal((await rekap()).find((x) => x.nama.startsWith('Pak Budi')).hadiah.length, 1)
})

test('tempel: semua atau tidak sama sekali, kirim ulang tidak dobel, bisa dibatalkan, TV tidak menyambut', async () => {
  const isi = [{ id: U(20), nama: 'Bu Sri', pax: 3, asal: 'kantor', hadiah: { id: U(120), jenis: 'amplop', nominal: 50000 } }, { id: U(21), guest_id: G, pax: 1, hadiah: { id: U(121), jenis: 'kado', catatan: 'Panci' } }]
  assert.match(await err(as(O, 'select gb_tempel($1,$2)', [E1, JSON.stringify([...isi, { id: U(22), nama: '' }])])), /Baris 3: Nama/)
  assert.match(await err(as(O, 'select gb_tempel($1,$2)', [E1, JSON.stringify([{ id: 'bukan-uuid', nama: 'A' }])])), /Baris 1: isinya belum benar/)
  assert.equal((await q('select count(*)::int n from guestbook_checkins where id=$1', [U(20)]))[0].n, 0, 'gagal satu = tidak ada yang masuk')
  assert.deepEqual(await one(O, 'select gb_tempel($1,$2)', [E1, JSON.stringify(isi)]), { tamu: 1, hadiah: 2 })
  assert.deepEqual(await one(O, 'select gb_tempel($1,$2)', [E1, JSON.stringify(isi)]), { tamu: 0, hadiah: 0 })
  assert.equal((await q('select checkin_id from guestbook_gifts where id=$1', [U(121)]))[0].checkin_id, U(1), 'tamu yang sudah hadir hanya ditambah hadiahnya')
  assert.equal((await one(null, 'select gb_tv_feed($1)', ['acara'])).arrivals.filter((a) => a.id === U(20)).length, 0)
  const [r] = await daftar(); assert.equal(r.aksi, 'tempel'); await as(O, 'select gb_catatan_kembalikan($1)', [r.id])
  assert.equal((await q('select count(*)::int n from guestbook_checkins where id=$1', [U(20)]))[0].n, 0)
  assert.equal((await q('select count(*)::int n from guestbook_checkins where id=$1', [U(1)]))[0].n, 1, 'tamu lama tidak ikut terhapus')
  assert.match(await err(as(O, 'select gb_tempel($1,$2)', [E1, '[]'])), /1 sampai 500/)
})

test('sakelar: menolak di semua pintu, tidak menimpa setelan lain, menyala lagi', async () => {
  await atur('{"mati":{"ucapan":true}}'); const g = await atur('{"mati":{"hadiah":true,"kapsul":true,"tamu":true,"foto":true}}')
  assert.equal(g.mode_tamu, 'santai'); assert.equal(g.mati.ucapan, true)
  const mati = /sedang dimatikan/
  assert.match(await err(as(null, `select submit_wish('acara',null,'Ani','Selamat ya',false,null)`)), mati)
  assert.match(await err(as(null, `select gb_capsule_submit('acara','Ani','Sampai jumpa',null)`)), mati)
  assert.match(await err(catat(U(30), 'Ani')), mati); assert.match(await err(kado(U(130), U(1))), mati)
  await as(O, 'select gb_tempel($1,$2)', [E1, JSON.stringify([{ id: U(31), nama: 'Dari kertas' }])]) // pemilik tetap bisa
  await as(null, `select submit_wish('lain',null,'Ani','Selamat ya',false,null)`)                    // acara lain tidak ikut
  await atur('{"mati":{"ucapan":false,"tamu":false,"hadiah":false,"kapsul":false}}')
  await as(null, `select submit_wish('acara',null,'Ani','Selamat ya',false,null)`); await catat(U(30), 'Ani'); await kado(U(130), U(30))
  await atur('{"mati":{"tv":true}}'); let t = await one(null, 'select gb_tv_feed($1)', ['acara']); assert.equal(t.mati, true); assert.deepEqual(t.items, [])
  await atur('{"mati":{"tv":false}}'); t = await one(null, 'select gb_tv_feed($1)', ['acara']); assert.equal(t.mati, undefined); assert.equal(t.items.length, 1)
  const datang = async () => { const f = await one(null, 'select gb_tv_feed($1)', ['acara']); return [f.arrivals.map((a) => a.name), f.hadir, f.items.length] }
  const semula = await datang(); assert.deepEqual(semula[0], ['Tante Rina'])
  await atur('{"mati":{"sambutan":true}}'); assert.deepEqual(await datang(), [[], semula[1], semula[2]], 'sambutan mati: nama tidak dikirim ke TV, hitungan dan ucapan tetap')
  await atur('{"mati":{"sambutan":false}}'); assert.deepEqual(await datang(), semula)
  let k = await atur('{"teks":{"ajakan":"Tulis doa untuk kami.","tv":"Doa untuk"}}'); assert.equal(k.teks.tv, 'Doa untuk'); assert.deepEqual(k.teks_lama, {}); assert.equal(k.mati.ucapan, false)
  k = await atur('{"teks":{"tv":"Kabar untuk"}}'); assert.deepEqual(k.teks, { tv: 'Kabar untuk' }); assert.equal(k.teks_lama.ajakan, 'Tulis doa untuk kami.')
  k = await atur('{"bahasa":"id"}'); assert.equal(k.teks.tv, 'Kabar untuk'); assert.equal(k.teks_lama.tv, 'Doa untuk')
  for (const s of ['{"teks":{"lain":"x"}}', '{"teks":{"tv":5}}', '{"teks":{"tv":"  "}}', '{"teks":{"tv":"<b>"}}', '{"teks":[]}', '{"teks_lama":{}}', JSON.stringify({ teks: { tv: 'x'.repeat(31) } })]) assert.match(await err(atur(s)), /Setelan tidak valid/, s)
  for (const s of ['{"approval":true}', '{"mati":{"semua":true}}', '{"mati":{"tv":"ya"}}', '{"bahasa":"xx"}', '[]']) assert.match(await err(atur(s)), /Setelan tidak valid/, s)
  assert.equal((await atur('{"bahasa":"id+en","catat_nominal":false}')).bahasa, 'id+en')
})

test('batas simpan: catatan terhapus dan foto hadiahnya ikut dibersihkan', async () => {
  await as(O, 'select gb_catatan_hapus($1,$2)', ['hadir', U(1)])
  await q(`update events set config = jsonb_set(config,'{date}','"2026-01-01T10:00:00+08:00"') where id=$1`, [E1])
  await as(O, 'select gb_bersihkan()')
  assert.equal((await q('select count(*)::int n from gb_catatan_riwayat'))[0].n, 0)
  assert.equal((await as(O, 'select gb_hapus_r2_ambil() k'))[0].k.length, 1)
  await q('delete from events where id=$1', [E1])
})

test('BATAL-mandiri.sql: semua menyala lagi, halaman tamu dan pembersihan tetap jalan', async () => {
  const E = await one(X, `select id from events where slug='lain'`)
  await as(X, 'select gb_atur($1,$2)', [E, '{"mati":{"ucapan":true,"tv":true}}'])
  const batal = f('../BATAL-mandiri.sql').replaceAll('kenari.', 'public.'); await db.exec(batal); await db.exec(batal)
  await as(null, `select submit_wish('lain',null,'Ani','Selamat ya',false,null)`)
  assert.equal((await one(null, 'select gb_tv_feed($1)', ['lain'])).items.length > 0, true); await as(X, 'select gb_bersihkan()')
  await db.exec(f('../guestbook.sql')); await as(X, 'select gb_catatan_daftar($1)', [E])   // bisa dipasang lagi
})
